"""Authentication, built-in 6-digit phone TOTP, Passkey, and enterprise IdP endpoints."""

from __future__ import annotations

import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from onepam.auth.connectors import AuthProviderConfig, OIDCConnector, SAML2Connector
from onepam.auth.passkey import (
    PasskeyChallenge,
    PasskeyCredentialOut,
    PasskeyRegistrationIn,
)
from onepam.auth.rbac import Principal, PrincipalDep, has_permission, require_permission
from onepam.auth.tokens import issue_token
from onepam.core.state import StateDep

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _require_self_or_auth_manage(principal: Principal, target_username: str) -> None:
    """Allow authenticated users to manage their own MFA, or admins with ``auth:manage``."""
    if (
        principal.authenticated
        and principal.username != target_username
        and not has_permission(principal.role, "auth:manage")
    ):
        raise HTTPException(
            status_code=403,
            detail=f"Role '{principal.role}' cannot manage authentication for '{target_username}'",
        )


class LoginRequest(BaseModel):
    """Local username/password login payload with optional 6-digit TOTP code."""

    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)
    totp_code: str | None = Field(default=None, max_length=12)


class LoginResponse(BaseModel):
    """Login outcome including bearer token or pending MFA step-up status."""

    status: str
    access_token: str = ""
    token_type: str = "bearer"
    username: str
    role: str
    mfa_required: bool = False


class TOTPEnrollRequest(BaseModel):
    """Request to enroll a user's 6-digit Google/Microsoft Phone Authenticator."""

    username: str = Field(default="admin", min_length=1, max_length=64)


class TOTPEnrollOut(BaseModel):
    """Provisioning QR payload and single-use backup codes returned on enrollment."""

    username: str
    issuer: str
    otpauth_uri: str
    secret_masked: str
    recovery_codes: list[str]


class TOTPVerifyRequest(BaseModel):
    """6-digit verification code entered from the operator's authenticator app."""

    username: str = Field(default="admin", min_length=1, max_length=64)
    code: str = Field(min_length=6, max_length=12)


class PasskeyChallengeRequest(BaseModel):
    """Request a fresh WebAuthn registration/assertion challenge."""

    username: str = Field(default="admin", min_length=1, max_length=64)


async def _handle_failed_login(
    *,
    state: StateDep,
    username: str,
    client_ip: str,
    reason: str,
) -> None:
    """Record failed authentication attempt and write a tamper-evident lockout event."""
    attempts, newly_locked = await state.login_limiter.record_failure(username, client_ip)
    if newly_locked:
        await state.audit_service.record_event(
            event_category="auth",
            actor=username,
            zone="corp",
            action="auth_lockout",
            target=username,
            payload={
                "client_ip": client_ip,
                "attempts": attempts,
                "window_seconds": state.settings.login_window_seconds,
                "reason": reason,
            },
        )


@router.post("/login", response_model=LoginResponse)
async def login_local(
    payload: LoginRequest,
    request: Request,
    response: Response,
    state: StateDep,
) -> LoginResponse:
    """Authenticate local Argon2id credentials and optional built-in 6-digit TOTP."""
    client_ip = request.client.host if request.client else "unknown"
    allowed, retry_after = await state.login_limiter.check_allowed(payload.username, client_ip)
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail="Too many failed login attempts",
            headers={"Retry-After": str(retry_after)},
        )

    user = await state.auth_store.verify_local_credentials(payload.username, payload.password)
    if user is None:
        await _handle_failed_login(
            state=state,
            username=payload.username,
            client_ip=client_ip,
            reason="invalid_credentials",
        )
        raise HTTPException(status_code=401, detail="Invalid username or password")

    if user.totp_enabled:
        if not payload.totp_code:
            pending = issue_token(
                subject=user.username,
                role=user.role,
                zones=user.zones,
                master_key_b64=state.settings.master_key,
                token_type="mfa_pending",
                mfa_verified=False,
                ttl_seconds=300,
            )
            return LoginResponse(
                status="mfa_required",
                access_token=pending,
                username=user.username,
                role=user.role,
                mfa_required=True,
            )
        if not state.totp_manager.verify_with_replay_guard(
            username=user.username,
            encrypted_secret=user.totp_encrypted_secret,
            code=payload.totp_code,
            crypto=state.crypto,
        ):
            await _handle_failed_login(
                state=state,
                username=payload.username,
                client_ip=client_ip,
                reason="invalid_totp",
            )
            raise HTTPException(
                status_code=401,
                detail="Invalid or already consumed 6-digit TOTP code",
            )

    await state.login_limiter.reset(payload.username, client_ip)
    token = issue_token(
        subject=user.username,
        role=user.role,
        zones=user.zones,
        master_key_b64=state.settings.master_key,
        token_type="access",
        mfa_verified=True,
    )
    cookie_secure = state.settings.hsts_enabled or request.url.scheme == "https"
    response.set_cookie(
        key="airlock_session",
        value=token,
        httponly=True,
        secure=cookie_secure,
        samesite="lax",
        max_age=3600,
    )
    return LoginResponse(
        status="authenticated",
        access_token=token,
        username=user.username,
        role=user.role,
        mfa_required=False,
    )


@router.get("/me", response_model=Principal)
async def get_me(principal: PrincipalDep) -> Principal:
    """Return the active caller principal and zone permissions."""
    return principal


@router.post("/logout")
async def logout_local(
    request: Request,
    response: Response,
    state: StateDep,
) -> dict[str, str]:
    """Clear the HttpOnly Airlock operator session cookie."""
    cookie_secure = state.settings.hsts_enabled or request.url.scheme == "https"
    response.delete_cookie(
        key="airlock_session",
        httponly=True,
        secure=cookie_secure,
        samesite="lax",
    )
    return {"status": "logged_out"}


@router.post("/totp/enroll", response_model=TOTPEnrollOut)
async def enroll_phone_authenticator(
    payload: TOTPEnrollRequest,
    state: StateDep,
    principal: PrincipalDep,
) -> TOTPEnrollOut:
    """Enroll a 6-digit RFC 6238 phone authenticator (Google/Microsoft Authenticator)."""
    _require_self_or_auth_manage(principal, payload.username)
    bundle = state.totp_manager.enroll(
        username=payload.username,
        crypto=state.crypto,
        issuer=state.settings.brand_name,
    )
    await state.auth_store.save_totp_enrollment(
        username=payload.username,
        encrypted_secret=bundle.encrypted_secret,
        recovery_hashes=bundle.recovery_code_hashes,
        enabled=False,
    )
    return TOTPEnrollOut(
        username=bundle.username,
        issuer=bundle.issuer,
        otpauth_uri=bundle.otpauth_uri,
        secret_masked=bundle.secret_masked,
        recovery_codes=bundle.recovery_codes,
    )


@router.post("/totp/verify")
async def verify_phone_authenticator(
    payload: TOTPVerifyRequest,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Verify a 6-digit phone authenticator code and activate TOTP on the account."""
    _require_self_or_auth_manage(principal, payload.username)
    user = await state.auth_store.get_user(payload.username)
    if user is None or not user.totp_encrypted_secret:
        raise HTTPException(status_code=404, detail="TOTP enrollment not found for user")
    valid = state.totp_manager.verify_with_replay_guard(
        username=payload.username,
        encrypted_secret=user.totp_encrypted_secret,
        code=payload.code,
        crypto=state.crypto,
    )
    if not valid:
        raise HTTPException(status_code=401, detail="Invalid or replayed 6-digit TOTP code")
    await state.auth_store.activate_totp(payload.username)
    return {"verified": True, "username": payload.username, "mfa_method": "totp_6_digit"}


@router.post("/passkey/challenge", response_model=PasskeyChallenge)
async def create_passkey_challenge(
    payload: PasskeyChallengeRequest,
    state: StateDep,
    principal: PrincipalDep,
) -> PasskeyChallenge:
    """Issue a WebAuthn FIDO2 Passkey registration/login challenge."""
    _require_self_or_auth_manage(principal, payload.username)
    return state.passkey_manager.issue_challenge(payload.username)


@router.post("/passkey/register", response_model=PasskeyCredentialOut)
async def register_passkey(
    payload: PasskeyRegistrationIn,
    state: StateDep,
    principal: PrincipalDep,
) -> PasskeyCredentialOut:
    """Verify clientDataJSON challenge/origin and save the registered Passkey."""
    _require_self_or_auth_manage(principal, payload.username)
    try:
        state.passkey_manager.verify_client_data(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return await state.auth_store.add_passkey(
        username=payload.username,
        credential_id=payload.credential_id,
        public_key_pem=payload.public_key_pem,
        device_label=payload.device_label,
    )


@router.get("/passkey/{username}", response_model=list[PasskeyCredentialOut])
async def list_user_passkeys(
    username: str,
    state: StateDep,
    principal: PrincipalDep,
) -> list[PasskeyCredentialOut]:
    """List registered FIDO2 Passkeys for an account."""
    _require_self_or_auth_manage(principal, username)
    return await state.auth_store.list_passkeys(username)


@router.get(
    "/providers",
    response_model=list[AuthProviderConfig],
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def list_identity_providers(state: StateDep) -> list[AuthProviderConfig]:
    """List configured LDAP/AD, RADIUS, OIDC, SAML 2.0, and CAS connectors."""
    return await state.auth_store.list_providers()


@router.post(
    "/providers",
    response_model=AuthProviderConfig,
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def upsert_identity_provider(
    payload: AuthProviderConfig,
    state: StateDep,
) -> AuthProviderConfig:
    """Create or update an enterprise identity connector configuration."""
    return await state.auth_store.upsert_provider(payload)


@router.post("/oidc/pkce")
async def generate_oidc_pkce_authorize_url(
    state: StateDep,
    provider_id: str = "idp-entra-oidc",
) -> dict[str, str]:
    """Generate S256 PKCE verifier/challenge and OIDC authorize URL for an enabled IdP."""
    providers = {p.id: p for p in await state.auth_store.list_providers()}
    cfg = providers.get(provider_id)
    if cfg is None or cfg.kind != "oidc":
        raise HTTPException(status_code=404, detail="OIDC provider not found")
    public_base = state.settings.public_url.rstrip("/")
    connector = OIDCConnector(cfg, redirect_uri=f"{public_base}/auth/callback")
    verifier, challenge = connector.generate_pkce_pair()
    auth_url = connector.build_authorize_url(
        auth_endpoint=f"{cfg.endpoint.rstrip('/')}/authorize",
        state=secrets.token_urlsafe(16),
        code_challenge=challenge,
    )
    return {"code_verifier": verifier, "code_challenge": challenge, "authorize_url": auth_url}


@router.get("/saml/metadata")
async def get_saml_sp_metadata(state: StateDep) -> dict[str, str]:
    """Return SAML 2.0 Service Provider metadata XML."""
    public_base = state.settings.public_url.rstrip("/")
    connector = SAML2Connector(
        entity_id="urn:eigenia:airlock:sp",
        acs_url=f"{public_base}/api/v1/auth/saml/acs",
        expected_issuer="https://sso.eigenia.internal/idp/saml2",
    )
    return {"entity_id": connector.entity_id, "metadata_xml": connector.build_sp_metadata()}
