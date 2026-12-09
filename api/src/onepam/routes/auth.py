"""Authentication, built-in 6-digit phone TOTP, Passkey, and enterprise IdP endpoints."""

from __future__ import annotations

import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from onepam.auth.cas_client import LiveCASAuthenticator
from onepam.auth.connectors import AuthProviderConfig, OIDCConnector, SAML2Connector
from onepam.auth.ldap_client import LiveLDAPAuthenticator
from onepam.auth.oidc_client import LiveOIDCAuthenticator
from onepam.auth.passkey import (
    PasskeyAssertionIn,
    PasskeyChallenge,
    PasskeyCredentialOut,
    PasskeyRegistrationIn,
)
from onepam.auth.radius_client import LiveRADIUSAuthenticator
from onepam.auth.rbac import (
    ROLE_PERMISSIONS,
    Principal,
    PrincipalDep,
    has_permission,
    require_permission,
)
from onepam.auth.saml_client import VerifiedSAMLValidator
from onepam.auth.store import UserOut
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
    password_change_required: bool = False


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


class LDAPLoginRequest(BaseModel):
    """Live LDAP / Active Directory bind request."""

    provider_id: str = "idp-corp-ldap"
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class RADIUSLoginRequest(BaseModel):
    """Live UDP RADIUS Access-Request / Challenge-Response request."""

    provider_id: str = "idp-ot-radius"
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)
    shared_secret: str = Field(default="airlock-radius-secret", min_length=1)
    challenge_state: str = ""


class OIDCCallbackRequest(BaseModel):
    """OIDC S256 PKCE authorization code exchange payload."""

    provider_id: str = "idp-entra-oidc"
    code: str = Field(min_length=1)
    code_verifier: str = Field(min_length=20)
    token_endpoint: str | None = None
    jwks_uri: str | None = None
    state: str | None = None


class SAMLACSRequest(BaseModel):
    """SAML 2.0 XMLDSig signed assertion Consumer Service payload."""

    provider_id: str = "idp-eu-saml"
    saml_response: str = Field(min_length=16)
    idp_x509_cert_pem: str | None = None


class CASLoginRequest(BaseModel):
    """CAS 2.0/3.0 ticket validation payload."""

    provider_id: str = "idp-legacy-cas"
    ticket: str = Field(min_length=4)


class MeOut(Principal):
    """Caller identity enriched with resolved RBAC permission strings for UI filtering."""

    permissions: list[str] = Field(default_factory=list)
    password_change_required: bool = False


class UserCreateIn(BaseModel):
    """Admin payload creating a local Airlock user account."""

    username: str = Field(min_length=1, max_length=64)
    display_name: str = Field(default="", max_length=128)
    role: str = "Operator"
    zones: list[str] = Field(default_factory=lambda: ["*"])
    password: str = Field(min_length=12, max_length=256)
    email: str = Field(default="", max_length=200)
    persona: str = Field(default="", max_length=64)


class UserUpdateIn(BaseModel):
    """Admin payload updating a local Airlock user account."""

    display_name: str | None = Field(default=None, max_length=128)
    role: str | None = None
    zones: list[str] | None = None
    password: str | None = Field(default=None, max_length=256)
    email: str | None = Field(default=None, max_length=200)
    persona: str | None = Field(default=None, max_length=64)


class ChangeMyPasswordIn(BaseModel):
    """Self-service password rotation payload."""

    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)


def _issue_session_response(
    *,
    request: Request,
    response: Response,
    state: StateDep,
    username: str,
    role: str,
    zones: list[str],
    mfa_verified: bool = True,
) -> LoginResponse:
    """Issue signed JWT and HttpOnly session cookie consistently across auth flows."""
    token = issue_token(
        subject=username,
        role=role,
        zones=zones,
        master_key_b64=state.settings.master_key,
        token_type="access",
        mfa_verified=mfa_verified,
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
        username=username,
        role=role,
        mfa_required=False,
    )


_OIDC_STATE_TTL_SECONDS = 600.0
_OIDC_MAX_PENDING_STATES = 1024
_OIDC_PENDING_STATES: dict[str, tuple[str, float]] = {}


def _issue_oidc_state(provider_id: str) -> str:
    """Create and record a short-lived server-side OIDC CSRF state token."""
    now = time.monotonic()
    expired = [k for k, (_, exp) in _OIDC_PENDING_STATES.items() if exp <= now]
    for key in expired:
        _OIDC_PENDING_STATES.pop(key, None)
    while len(_OIDC_PENDING_STATES) >= _OIDC_MAX_PENDING_STATES:
        oldest = next(iter(_OIDC_PENDING_STATES))
        _OIDC_PENDING_STATES.pop(oldest, None)
    token = secrets.token_urlsafe(16)
    _OIDC_PENDING_STATES[token] = (provider_id, now + _OIDC_STATE_TTL_SECONDS)
    return token


def _consume_oidc_state(state_token: str, provider_id: str) -> None:
    """Validate and consume a server-side OIDC CSRF state token."""
    entry = _OIDC_PENDING_STATES.pop(state_token, None)
    now = time.monotonic()
    if entry is None:
        raise HTTPException(
            status_code=400,
            detail="Invalid, expired, or already consumed OIDC state",
        )
    stored_provider, expires_at = entry
    if expires_at <= now or stored_provider != provider_id:
        raise HTTPException(
            status_code=400,
            detail="Invalid, expired, or already consumed OIDC state",
        )


async def _enforce_login_gates(
    *,
    request: Request,
    state: StateDep,
    username: str,
) -> str:
    """Enforce LoginACL IP rules and brute-force rate limiting for login endpoints."""
    client_ip = request.client.host if request.client else "unknown"
    ip_allowed, ip_reason = state.policy_store.evaluate_login_ip(client_ip)
    if not ip_allowed:
        raise HTTPException(status_code=403, detail=ip_reason)

    allowed, retry_after = await state.login_limiter.check_allowed(username, client_ip)
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail="Too many failed login attempts",
            headers={"Retry-After": str(retry_after)},
        )
    return client_ip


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
    client_ip = await _enforce_login_gates(
        request=request, state=state, username=payload.username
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
        if not await state.totp_manager.verify_with_replay_guard_async(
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
        password_change_required=user.must_change_password,
    )


@router.get("/me", response_model=MeOut)
async def get_me(principal: PrincipalDep, state: StateDep) -> MeOut:
    """Return the active caller principal, zone scopes, and resolved permissions."""
    perms = sorted(ROLE_PERMISSIONS.get(principal.role, frozenset()))
    change_required = False
    if principal.authenticated:
        user = await state.auth_store.get_user(principal.username)
        change_required = bool(user is not None and user.must_change_password)
    return MeOut(
        **principal.model_dump(),
        permissions=perms,
        password_change_required=change_required,
    )


@router.get(
    "/users",
    response_model=list[UserOut],
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def list_users(state: StateDep) -> list[UserOut]:
    """List local user accounts without exposing password hashes or TOTP secrets."""
    return await state.auth_store.list_users()


@router.post(
    "/users",
    response_model=UserOut,
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def create_user(
    payload: UserCreateIn,
    state: StateDep,
    principal: PrincipalDep,
) -> UserOut:
    """Create a new local user with RBAC role and Argon2id password complexity check."""
    if payload.role not in ROLE_PERMISSIONS:
        raise HTTPException(status_code=400, detail=f"Invalid role '{payload.role}'")
    try:
        user = await state.auth_store.create_user(
            username=payload.username,
            display_name=payload.display_name,
            role=payload.role,
            zones=payload.zones,
            password=payload.password,
            email=payload.email,
            persona=payload.persona,
        )
    except FileExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await state.audit_service.record_event(
        event_category="auth",
        actor=principal.username,
        zone="corp",
        action="USER_CREATED",
        target=user.username,
        payload={"role": user.role, "zones": user.zones},
    )
    return user


@router.patch(
    "/users/{username}",
    response_model=UserOut,
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def update_user(
    username: str,
    payload: UserUpdateIn,
    state: StateDep,
    principal: PrincipalDep,
) -> UserOut:
    """Update a local user's display name, role, zones, or password."""
    if payload.role is not None and payload.role not in ROLE_PERMISSIONS:
        raise HTTPException(status_code=400, detail=f"Invalid role '{payload.role}'")
    try:
        updated = await state.auth_store.update_user(
            username,
            display_name=payload.display_name,
            role=payload.role,
            zones=payload.zones,
            password=payload.password,
            email=payload.email,
            persona=payload.persona,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await state.audit_service.record_event(
        event_category="auth",
        actor=principal.username,
        zone="corp",
        action="USER_UPDATED",
        target=username,
        payload={"role": updated.role, "zones": updated.zones},
    )
    return updated


@router.delete(
    "/users/{username}",
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def delete_user(
    username: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Delete a local user account (blocks deleting self or the last SystemAdmin)."""
    if principal.authenticated and principal.username == username:
        raise HTTPException(status_code=400, detail="Cannot delete the currently logged-in user")
    target = await state.auth_store.get_user(username)
    if target is None:
        raise HTTPException(status_code=404, detail=f"User '{username}' not found")
    if target.role == "SystemAdmin":
        admins = [u for u in await state.auth_store.list_users() if u.role == "SystemAdmin"]
        if len(admins) <= 1:
            raise HTTPException(status_code=400, detail="Cannot delete the last SystemAdmin user")
    await state.auth_store.delete_user(username)
    await state.audit_service.record_event(
        event_category="auth",
        actor=principal.username,
        zone="corp",
        action="USER_DELETED",
        target=username,
        payload={},
    )
    return {"deleted": True, "username": username}


@router.post(
    "/users/{username}/reset-mfa",
    dependencies=[Depends(require_permission("auth:manage"))],
)
async def reset_user_mfa(
    username: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Reset TOTP enrollment and recovery codes for a user account."""
    ok = await state.auth_store.reset_mfa(username)
    if not ok:
        raise HTTPException(status_code=404, detail=f"User '{username}' not found")
    await state.audit_service.record_event(
        event_category="auth",
        actor=principal.username,
        zone="corp",
        action="USER_MFA_RESET",
        target=username,
        payload={},
    )
    return {"reset": True, "username": username, "totp_enabled": False}


@router.post("/users/me/password")
async def change_my_password(
    payload: ChangeMyPasswordIn,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Allow an authenticated user to change their own password with history enforcement."""
    verified = await state.auth_store.verify_local_credentials(
        principal.username, payload.current_password
    )
    if verified is None:
        raise HTTPException(status_code=401, detail="Current password is incorrect")
    try:
        await state.auth_store.rotate_local_password(principal.username, payload.new_password)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    await state.audit_service.record_event(
        event_category="auth",
        actor=principal.username,
        zone="corp",
        action="USER_PASSWORD_CHANGED",
        target=principal.username,
        payload={},
    )
    return {"changed": True, "username": principal.username}


@router.delete("/passkeys/{cred_id}")
async def delete_passkey(
    cred_id: str,
    state: StateDep,
    principal: PrincipalDep,
) -> dict[str, object]:
    """Delete a FIDO2 Passkey credential (allowed for passkey owner or ``auth:manage``)."""
    owner = await state.auth_store.get_passkey_owner(cred_id)
    if owner is None:
        raise HTTPException(status_code=404, detail=f"Passkey '{cred_id}' not found")
    _require_self_or_auth_manage(principal, owner)
    await state.auth_store.delete_passkey(cred_id)
    await state.audit_service.record_event(
        event_category="auth",
        actor=principal.username,
        zone="corp",
        action="PASSKEY_DELETED",
        target=cred_id,
        payload={"owner": owner},
    )
    return {"deleted": True, "credential_id": cred_id}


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
    try:
        await state.auth_store.save_totp_enrollment(
            username=payload.username,
            encrypted_secret=bundle.encrypted_secret,
            recovery_hashes=bundle.recovery_code_hashes,
            enabled=False,
        )
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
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
    valid = await state.totp_manager.verify_with_replay_guard_async(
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
        cose_key_b64=payload.cose_key_b64,
    )


@router.post("/passkey/login/challenge", response_model=PasskeyChallenge)
async def create_passkey_login_challenge(
    payload: PasskeyChallengeRequest,
    state: StateDep,
) -> PasskeyChallenge:
    """Issue a public passwordless WebAuthn FIDO2 assertion challenge."""
    return state.passkey_manager.issue_challenge(payload.username)


@router.post("/passkey/login/verify", response_model=LoginResponse)
async def verify_passkey_login(
    payload: PasskeyAssertionIn,
    request: Request,
    response: Response,
    state: StateDep,
) -> LoginResponse:
    """Verify cryptographic FIDO2 Passkey signature & sign_count and issue Airlock session."""
    client_ip = await _enforce_login_gates(
        request=request, state=state, username=payload.username
    )
    cred_row = await state.auth_store.get_passkey_key_and_count(
        username=payload.username,
        credential_id=payload.credential_id,
    )
    if cred_row is None:
        await _handle_failed_login(
            state=state,
            username=payload.username,
            client_ip=client_ip,
            reason="passkey_not_found",
        )
        raise HTTPException(status_code=404, detail="Registered Passkey not found")
    cose_key_b64, prev_count = cred_row
    try:
        next_count = state.passkey_manager.verify_fido2_assertion(
            payload=payload,
            cose_key_b64=cose_key_b64,
            previous_sign_count=prev_count,
        )
    except Exception as exc:  # noqa: BLE001
        await _handle_failed_login(
            state=state,
            username=payload.username,
            client_ip=client_ip,
            reason="invalid_passkey",
        )
        raise HTTPException(status_code=401, detail=f"FIDO2 verification failed: {exc}") from exc

    await state.login_limiter.reset(payload.username, client_ip)
    await state.auth_store.update_passkey_sign_count(payload.credential_id, next_count)
    user = await state.auth_store.get_user(payload.username)
    role = user.role if user else "Operator"
    zones = user.zones if user else ["eu-prod"]
    return _issue_session_response(
        request=request,
        response=response,
        state=state,
        username=payload.username,
        role=role,
        zones=zones,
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
    if not cfg.enabled:
        raise HTTPException(status_code=403, detail="Identity provider is disabled")
    public_base = state.settings.public_url.rstrip("/")
    connector = OIDCConnector(cfg, redirect_uri=f"{public_base}/auth/callback")
    verifier, challenge = connector.generate_pkce_pair()
    oidc_state = _issue_oidc_state(cfg.id)
    auth_url = connector.build_authorize_url(
        auth_endpoint=f"{cfg.endpoint.rstrip('/')}/authorize",
        state=oidc_state,
        code_challenge=challenge,
    )
    return {
        "code_verifier": verifier,
        "code_challenge": challenge,
        "state": oidc_state,
        "authorize_url": auth_url,
    }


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


@router.post("/ldap/login", response_model=LoginResponse)
async def login_with_ldap(
    payload: LDAPLoginRequest,
    request: Request,
    response: Response,
    state: StateDep,
) -> LoginResponse:
    """Authenticate an operator against configured LDAPS / Active Directory servers."""
    client_ip = await _enforce_login_gates(
        request=request, state=state, username=payload.username
    )
    providers = {p.id: p for p in await state.auth_store.list_providers()}
    cfg = providers.get(payload.provider_id)
    if cfg is None or cfg.kind != "ldap":
        raise HTTPException(status_code=404, detail="LDAP provider not found")
    if not cfg.enabled:
        raise HTTPException(status_code=403, detail="Identity provider is disabled")
    if not payload.password.strip():
        await _handle_failed_login(
            state=state,
            username=payload.username,
            client_ip=client_ip,
            reason="empty_ldap_password",
        )
        raise HTTPException(status_code=401, detail="Password must not be empty")
    auth_client = LiveLDAPAuthenticator(cfg)
    result = await auth_client.authenticate(payload.username, payload.password)
    if not result.authenticated:
        await _handle_failed_login(
            state=state,
            username=payload.username,
            client_ip=client_ip,
            reason="ldap_bind_failed",
        )
        raise HTTPException(status_code=401, detail=result.error or "LDAP bind failed")
    await state.login_limiter.reset(payload.username, client_ip)
    return _issue_session_response(
        request=request,
        response=response,
        state=state,
        username=result.username,
        role=result.role,
        zones=["*"],
    )


@router.post("/radius/login")
async def login_with_radius(
    payload: RADIUSLoginRequest,
    request: Request,
    response: Response,
    state: StateDep,
) -> dict[str, object]:
    """Authenticate or continue Challenge-Response MFA against UDP RADIUS servers."""
    client_ip = await _enforce_login_gates(
        request=request, state=state, username=payload.username
    )
    providers = {p.id: p for p in await state.auth_store.list_providers()}
    cfg = providers.get(payload.provider_id)
    if cfg is None or cfg.kind != "radius":
        raise HTTPException(status_code=404, detail="RADIUS provider not found")
    if not cfg.enabled:
        raise HTTPException(status_code=403, detail="Identity provider is disabled")
    if not payload.password.strip():
        await _handle_failed_login(
            state=state,
            username=payload.username,
            client_ip=client_ip,
            reason="empty_radius_password",
        )
        raise HTTPException(status_code=401, detail="Password must not be empty")
    effective_secret = cfg.radius_shared_secret.strip() or payload.shared_secret
    auth_client = LiveRADIUSAuthenticator(cfg, shared_secret=effective_secret)
    res = await auth_client.authenticate(
        username=payload.username,
        password=payload.password,
        challenge_state=payload.challenge_state,
    )
    if res.status == "challenge":
        return {
            "status": "challenge",
            "username": res.username,
            "reply_message": res.reply_message,
            "challenge_state": res.challenge_state,
        }
    if res.status != "accept":
        await _handle_failed_login(
            state=state,
            username=payload.username,
            client_ip=client_ip,
            reason="radius_rejected",
        )
        raise HTTPException(status_code=401, detail=res.reply_message or "RADIUS rejected")
    await state.login_limiter.reset(payload.username, client_ip)
    login_out = _issue_session_response(
        request=request,
        response=response,
        state=state,
        username=payload.username,
        role="Operator",
        zones=["ot-scada", "eu-prod"],
    )
    return login_out.model_dump()


@router.post("/oidc/callback", response_model=LoginResponse)
async def complete_oidc_callback(
    payload: OIDCCallbackRequest,
    request: Request,
    response: Response,
    state: StateDep,
) -> LoginResponse:
    """Exchange OIDC PKCE authorization code, verify JWKS id_token, and issue Airlock session."""
    if payload.token_endpoint is not None or payload.jwks_uri is not None:
        raise HTTPException(
            status_code=400,
            detail="Caller-supplied OIDC token_endpoint or jwks_uri overrides are forbidden",
        )
    rate_key = f"idp:{payload.provider_id}"
    client_ip = await _enforce_login_gates(request=request, state=state, username=rate_key)
    providers = {p.id: p for p in await state.auth_store.list_providers()}
    cfg = providers.get(payload.provider_id)
    if cfg is None or cfg.kind != "oidc":
        raise HTTPException(status_code=404, detail="OIDC provider not found")
    if not cfg.enabled:
        raise HTTPException(status_code=403, detail="Identity provider is disabled")
    if payload.state is not None:
        _consume_oidc_state(payload.state, cfg.id)
    redirect_uri = f"{state.settings.public_url.rstrip('/')}/auth/callback"
    client = LiveOIDCAuthenticator(cfg, redirect_uri=redirect_uri)
    try:
        verified = await client.exchange_and_verify(
            code=payload.code,
            code_verifier=payload.code_verifier,
            token_endpoint=cfg.token_endpoint or None,
            jwks_uri=cfg.jwks_uri or None,
        )
    except Exception as exc:  # noqa: BLE001
        await _handle_failed_login(
            state=state,
            username=rate_key,
            client_ip=client_ip,
            reason="oidc_verification_failed",
        )
        raise HTTPException(status_code=401, detail=f"OIDC verification failed: {exc}") from exc
    await state.login_limiter.reset(rate_key, client_ip)
    return _issue_session_response(
        request=request,
        response=response,
        state=state,
        username=verified.username,
        role=verified.role,
        zones=["*"],
    )


@router.post("/saml/acs", response_model=LoginResponse)
async def complete_saml_acs(
    payload: SAMLACSRequest,
    request: Request,
    response: Response,
    state: StateDep,
) -> LoginResponse:
    """Verify signed SAML 2.0 XMLDSig assertion with defusedxml and issue Airlock session."""
    if payload.idp_x509_cert_pem is not None:
        raise HTTPException(
            status_code=400,
            detail="Caller-supplied IdP certificate is forbidden",
        )
    rate_key = f"idp:{payload.provider_id}"
    client_ip = await _enforce_login_gates(request=request, state=state, username=rate_key)
    providers = {p.id: p for p in await state.auth_store.list_providers()}
    cfg = providers.get(payload.provider_id)
    if cfg is None or cfg.kind != "saml":
        raise HTTPException(status_code=404, detail="SAML provider not found")
    if not cfg.enabled:
        raise HTTPException(status_code=403, detail="Identity provider is disabled")
    pinned_cert = cfg.idp_x509_cert_pem.strip()
    if not pinned_cert:
        raise HTTPException(
            status_code=400,
            detail="SAML provider missing pinned IdP X.509 certificate",
        )
    validator = VerifiedSAMLValidator(
        entity_id="urn:eigenia:airlock:sp",
        acs_url=f"{state.settings.public_url.rstrip('/')}/api/v1/auth/saml/acs",
        expected_issuer=cfg.issuer.strip() or cfg.endpoint,
        idp_x509_cert_pem=pinned_cert,
    )
    try:
        attrs = validator.verify_and_extract(saml_response_b64_or_xml=payload.saml_response)
    except ValueError as exc:
        await _handle_failed_login(
            state=state,
            username=rate_key,
            client_ip=client_ip,
            reason="saml_verification_failed",
        )
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    await state.login_limiter.reset(rate_key, client_ip)
    return _issue_session_response(
        request=request,
        response=response,
        state=state,
        username=attrs["subject"],
        role="Operator",
        zones=["eu-prod"],
    )


@router.post("/cas/login", response_model=LoginResponse)
async def login_with_cas(
    payload: CASLoginRequest,
    request: Request,
    response: Response,
    state: StateDep,
) -> LoginResponse:
    """Validate a CAS 2.0/3.0 ticket and issue an Airlock session."""
    rate_key = f"idp:{payload.provider_id}"
    client_ip = await _enforce_login_gates(request=request, state=state, username=rate_key)
    providers = {p.id: p for p in await state.auth_store.list_providers()}
    cfg = providers.get(payload.provider_id)
    if cfg is None or cfg.kind != "cas":
        raise HTTPException(status_code=404, detail="CAS provider not found")
    if not cfg.enabled:
        raise HTTPException(status_code=403, detail="Identity provider is disabled")
    cas_client = LiveCASAuthenticator(
        cfg, service_url=f"{state.settings.public_url.rstrip('/')}/login"
    )
    try:
        username = await cas_client.validate_ticket(payload.ticket)
    except ValueError as exc:
        await _handle_failed_login(
            state=state,
            username=rate_key,
            client_ip=client_ip,
            reason="cas_validation_failed",
        )
        raise HTTPException(status_code=401, detail=str(exc)) from exc
    await state.login_limiter.reset(rate_key, client_ip)
    return _issue_session_response(
        request=request,
        response=response,
        state=state,
        username=username,
        role="Operator",
        zones=["eu-prod"],
    )
