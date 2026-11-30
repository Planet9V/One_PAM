"""Slim FastAPI application factory wiring middleware, state, lifespan, and routers."""

from __future__ import annotations

import sys
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from onepam import __version__
from onepam.accounts.rotator import CredentialRotator
from onepam.accounts.single_use import SingleUseAccessManager
from onepam.accounts.vault import SSHCAIssuer, VaultAccountStore, build_vault_backend
from onepam.assets.store import AssetStore
from onepam.audits.compliance import AuditChainService
from onepam.auth.passkey import PasskeyManager
from onepam.auth.ratelimit import LoginRateLimiter
from onepam.auth.store import AuthStore
from onepam.auth.totp import ReplayGuardedTOTP
from onepam.board.store import BoardStore
from onepam.core.config import AirlockSettings, get_settings
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.state import AirlockState
from onepam.graph.engine import build_demo_critical_infra_graph
from onepam.koko_bridge.signatures import KoKoSignatureVerifier
from onepam.mcp.oauth import MCPOAuthManager
from onepam.policies.store import PolicyStore
from onepam.routes import (
    assets_router,
    audits_router,
    auth_router,
    blueprint_router,
    board_router,
    graph_router,
    koko_handshake_router,
    koko_router,
    mcp_router,
    policies_router,
    search_router,
    sentinel_router,
    sessions_router,
    system_router,
    terminal_ws_router,
    workflows_router,
)
from onepam.search.embedder import Qwen3Embedder
from onepam.search.store import SessionSearchStore
from onepam.sentinel.copilot import OperatorCopilot
from onepam.sentinel.sequence_monitor import BoundedSequenceMonitor
from onepam.storage.service import StorageService
from onepam.workflows.store import WorkflowStore


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach hardened defensive HTTP security headers to all API responses."""

    def __init__(self, app, *, hsts_enabled: bool = False) -> None:
        super().__init__(app)
        self.hsts_enabled = hsts_enabled

    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        """Apply strict security headers onto outbound HTTP responses."""
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=()",
        )
        if self.hsts_enabled or request.url.scheme == "https":
            response.headers.setdefault(
                "Strict-Transport-Security",
                "max-age=31536000; includeSubDomains",
            )
        return response


def create_app(
    settings: AirlockSettings | None = None,
    *,
    search_store: SessionSearchStore | None = None,
) -> FastAPI:
    """Create and configure the Eigenia Airlock FastAPI application.

    Args:
        settings: Optional settings override (primarily for isolated unit tests).
        search_store: Optional injected search store (for isolated unit tests).

    Returns:
        FastAPI: Configured ASGI application with modular domain routers.
    """
    cfg = settings or get_settings()
    crypto = EnvelopeCrypto(cfg.master_key)
    embedder = Qwen3Embedder(
        base_url=cfg.embed_base_url,
        model=cfg.embed_model,
        api_key=cfg.embed_api_key,
        dimensions=cfg.embed_dimensions,
        timeout_seconds=cfg.embed_timeout_seconds,
        query_instruct=cfg.embed_query_instruct,
        verify_ssl=cfg.verify_ssl,
    )
    store = search_store or SessionSearchStore(database_url=cfg.database_url, embedder=embedder)
    graph_engine = build_demo_critical_infra_graph()
    auth_store = AuthStore(crypto=crypto)
    totp_manager = ReplayGuardedTOTP()
    passkey_manager = PasskeyManager(allowed_origins=cfg.cors_origins)
    asset_store = AssetStore()
    vault_store = VaultAccountStore(backend=build_vault_backend(cfg, crypto))
    ssh_ca = SSHCAIssuer()
    single_use = SingleUseAccessManager(
        vault_store=vault_store,
        ssh_ca=ssh_ca,
        redis_url=cfg.redis_url,
    )
    storage_service = StorageService(root_dir=cfg.storage_dir, crypto=crypto)
    koko_verifier = KoKoSignatureVerifier(
        bootstrap_token=cfg.bootstrap_token,
        signing_key=cfg.master_key,
    )
    board_store = BoardStore(organization=cfg.organization_name)
    workflow_store = WorkflowStore()
    sequence_monitor = BoundedSequenceMonitor()
    operator_copilot = OperatorCopilot()
    mcp_oauth = MCPOAuthManager(master_key_b64=cfg.master_key)
    policy_store = PolicyStore()
    audit_service = AuditChainService(signing_key=cfg.master_key)
    audit_service.seed_defaults()
    rotator = CredentialRotator(
        vault_store=vault_store,
        audit_service=audit_service,
        ssh_ca=ssh_ca,
        postgres_target_dsn=cfg.postgres_target_dsn,
    )
    login_limiter = LoginRateLimiter(
        redis_url=cfg.redis_url,
        max_attempts=cfg.login_max_attempts,
        window_seconds=cfg.login_window_seconds,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        try:
            await store.start()
            await store.ensure_schema()
            await store.seed_if_empty(organization=cfg.organization_name)
        except Exception as exc:  # noqa: BLE001
            print(
                f"[onepam-api] Startup search schema/seed skipped: {exc}",
                file=sys.stderr,
            )

        pool = getattr(store, "_pool", None)
        if pool is not None and not hasattr(pool, "assert_awaited_once"):
            auth_store.attach_pool(pool)
            asset_store.attach_pool(pool)
            vault_store.attach_pool(pool)
            single_use.attach_pool(pool)
            board_store.attach_pool(pool)
            workflow_store.attach_pool(pool)
            policy_store.attach_pool(pool)
            audit_service.attach_pool(pool)
            rotator.attach_pool(pool)

        try:
            await auth_store.ensure_schema_and_seed(
                bootstrap_username=cfg.bootstrap_admin_username,
                bootstrap_password=cfg.bootstrap_admin_password,
            )
            await asset_store.ensure_schema_and_seed()
            await vault_store.ensure_schema_and_load()
            await single_use.ensure_schema_and_load()
            await board_store.ensure_schema_and_seed()
            await workflow_store.ensure_schema_and_seed()
            await policy_store.ensure_schema_and_load()
            await audit_service.ensure_loaded_or_seed()
            await rotator.ensure_schema()
        except Exception as exc:  # noqa: BLE001
            print(
                f"[onepam-api] Startup domain schema/seed skipped: {exc}",
                file=sys.stderr,
            )

        try:
            yield
        finally:
            try:
                await store.close()
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[onepam-api] Shutdown cleanup skipped: {exc}",
                    file=sys.stderr,
                )

    app = FastAPI(
        title=cfg.brand_name,
        description=cfg.tagline,
        version=__version__,
        lifespan=lifespan,
    )
    app.state.airlock = AirlockState(
        settings=cfg,
        crypto=crypto,
        search_store=store,
        graph_engine=graph_engine,
        auth_store=auth_store,
        totp_manager=totp_manager,
        passkey_manager=passkey_manager,
        asset_store=asset_store,
        vault_store=vault_store,
        single_use=single_use,
        storage_service=storage_service,
        koko_verifier=koko_verifier,
        board_store=board_store,
        workflow_store=workflow_store,
        sequence_monitor=sequence_monitor,
        operator_copilot=operator_copilot,
        mcp_oauth=mcp_oauth,
        audit_service=audit_service,
        rotator=rotator,
        login_limiter=login_limiter,
        policy_store=policy_store,
    )

    app.add_middleware(SecurityHeadersMiddleware, hsts_enabled=cfg.hsts_enabled)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=cfg.allowed_hosts)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Requested-With"],
    )

    app.include_router(system_router)
    app.include_router(auth_router)
    app.include_router(assets_router)
    app.include_router(koko_router)
    app.include_router(koko_handshake_router)
    app.include_router(graph_router)
    app.include_router(workflows_router)
    app.include_router(sentinel_router)
    app.include_router(mcp_router)
    app.include_router(policies_router)
    app.include_router(audits_router)
    app.include_router(board_router)
    app.include_router(blueprint_router)
    app.include_router(sessions_router)
    app.include_router(search_router)
    app.include_router(terminal_ws_router)

    return app
