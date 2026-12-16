"""Slim FastAPI application factory wiring middleware, state, lifespan, and routers."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager, suppress
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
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
from onepam.concierge import ConciergeOrchestrator, ConciergeStore
from onepam.core.config import AirlockSettings, get_settings
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.errors import ControlPlaneStorageError
from onepam.core.kms import KMSAutoUnsealManager
from onepam.core.logging import configure_logging, get_logger
from onepam.core.runtime_settings import RuntimeSettingsStore
from onepam.core.state import AirlockState
from onepam.core.telemetry import build_telemetry_shipper, configure_opentelemetry
from onepam.edge.broker import EdgeTunnelBroker
from onepam.edge.store import EdgeNodeStore
from onepam.fleet.store import FleetStore
from onepam.gateways.av_scanner import SFTPAVScanner
from onepam.gateways.db_wire_proxy import DatabaseWireProxyManager
from onepam.gateways.historian_sql_proxy import HistorianQueryProxy
from onepam.gateways.https_ot_proxy import HTTPSOTPortalProxy
from onepam.gateways.ot_l7_proxy import OTProtocolProxyManager
from onepam.gateways.ssh_host_keys import HostKeyStore
from onepam.gateways.ssh_server import NativeSSHGateway
from onepam.graph.blueprint_store import OnboardingBlueprintStore
from onepam.graph.engine import build_demo_critical_infra_graph
from onepam.graph.seed_packs import rewire_installed_seed_packs
from onepam.graph.sync import start_graph_invalidation_subscriber
from onepam.importers.service import AssetImporterService
from onepam.koko_bridge.signatures import KoKoSignatureVerifier
from onepam.labs.store import LabEnvironmentStore
from onepam.mcp.oauth import MCPOAuthManager
from onepam.notifications import build_notification_service
from onepam.packs.loader import build_sentinel_profile, load_sector_pack
from onepam.policies.store import PolicyStore
from onepam.routes import (
    admin_router,
    assets_router,
    audits_router,
    auth_router,
    blueprint_router,
    board_router,
    concierge_router,
    edge_router,
    fips_router,
    fleet_router,
    gateways_router,
    graph_router,
    importers_router,
    koko_handshake_router,
    koko_router,
    labs_router,
    mcp_router,
    packs_router,
    policies_router,
    rdp_ws_router,
    scim_router,
    search_router,
    sentinel_router,
    sessions_router,
    setup_router,
    solutions_router,
    system_router,
    terminal_ws_router,
    workflows_router,
)
from onepam.scim.store import SCIMStore
from onepam.search.embedder import Qwen3Embedder
from onepam.search.store import SessionSearchStore
from onepam.sentinel.copilot import OperatorCopilot
from onepam.sentinel.sequence_monitor import BoundedSequenceMonitor
from onepam.solutions.store import SolutionLeadStore
from onepam.storage.service import MinIOS3Client, StorageService
from onepam.workflows.store import WorkflowStore
from onepam.workflows.ticketing import build_ticket_provider

_logger = get_logger(__name__)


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
    configure_logging(cfg.log_level)
    cfg.validate_production_security()
    strict_persistent = cfg.effective_strict_persistent_storage
    crypto = EnvelopeCrypto(cfg.master_key)
    embedder = Qwen3Embedder(
        base_url=cfg.embed_base_url,
        model=cfg.embed_model,
        api_key=cfg.embed_api_key,
        provider=cfg.embed_provider,
        api_version=cfg.embed_api_version,
        extra_headers=cfg.embed_extra_headers,
        dimensions=cfg.embed_dimensions,
        timeout_seconds=cfg.embed_timeout_seconds,
        query_instruct=cfg.embed_query_instruct,
        verify_ssl=cfg.verify_ssl,
    )
    store = search_store or SessionSearchStore(database_url=cfg.database_url, embedder=embedder)
    if not hasattr(store, "assert_awaited_once"):
        store.attach_redis(cfg.redis_url)
    graph_engine = build_demo_critical_infra_graph()
    auth_store = AuthStore(crypto=crypto, strict_persistent=strict_persistent)
    totp_manager = ReplayGuardedTOTP(strict_persistent=strict_persistent)
    if cfg.redis_url:
        totp_manager.attach_redis(cfg.redis_url)
    rp_id = urlparse(cfg.public_url).hostname or "localhost"
    passkey_manager = PasskeyManager(rp_id=rp_id, allowed_origins=cfg.cors_origins)
    active_pack = load_sector_pack(cfg.sector_pack, pack_file=cfg.sector_pack_file)
    sentinel_profile = build_sentinel_profile(active_pack)
    if not cfg.ot_zones:
        cfg.ot_zones = list(active_pack.safe_mode_zones)

    asset_store = AssetStore()
    asset_store.apply_sector_pack(active_pack)
    graph_engine.configure_sector_zones(
        high_risk_zones=active_pack.high_risk_zones,
        approval_zone_prefixes=active_pack.approval_zone_prefixes,
    )
    https_ot_proxy = HTTPSOTPortalProxy(
        asset_store=asset_store,
        allowed_hosts=tuple(cfg.https_proxy_allowed_hosts),
        verify_ssl=cfg.verify_ssl,
    )
    vault_store = VaultAccountStore(backend=build_vault_backend(cfg, crypto))
    historian_proxy = HistorianQueryProxy(
        asset_store=asset_store,
        vault_store=vault_store,
        verify_ssl=cfg.verify_ssl,
        sandbox_fallback_enabled=cfg.effective_sandbox_fallback,
    )
    host_key_store = HostKeyStore(crypto=crypto, storage_dir=cfg.storage_dir)
    ssh_ca = SSHCAIssuer(host_key_store=host_key_store)
    single_use = SingleUseAccessManager(
        vault_store=vault_store,
        ssh_ca=ssh_ca,
        redis_url=cfg.redis_url,
    )
    minio_client = (
        MinIOS3Client(
            endpoint=cfg.minio_endpoint,
            access_key=cfg.minio_access_key,
            secret_key=cfg.minio_secret_key,
            bucket=cfg.minio_bucket,
            region=cfg.minio_region,
        )
        if cfg.minio_endpoint and cfg.minio_access_key and cfg.minio_secret_key
        else None
    )
    storage_service = StorageService(
        root_dir=cfg.storage_dir, crypto=crypto, minio_client=minio_client
    )
    koko_verifier = KoKoSignatureVerifier(
        bootstrap_token=cfg.bootstrap_token,
        signing_key=cfg.master_key,
    )
    board_store = BoardStore(organization=cfg.organization_name)
    workflow_store = WorkflowStore(strict_persistent=strict_persistent)
    sequence_monitor = BoundedSequenceMonitor()
    operator_copilot = OperatorCopilot()
    mcp_oauth = MCPOAuthManager(
        master_key_b64=cfg.master_key,
        strict_persistent=strict_persistent,
    )
    policy_store = PolicyStore()
    runtime_settings = RuntimeSettingsStore(crypto=crypto)
    telemetry_shipper = build_telemetry_shipper(cfg)
    ticket_provider = build_ticket_provider(cfg)
    notification_service = build_notification_service(cfg)
    audit_service = AuditChainService(signing_key=cfg.master_key)
    audit_service.attach_siem(telemetry_shipper)
    audit_service.attach_compliance_controls(active_pack.compliance_controls)
    audit_service.seed_defaults()

    async def _ssh_audit_cb(actor: str, zone: str, action: str, payload: dict[str, object]) -> None:
        await audit_service.record_event(
            event_category="gateway",
            actor=actor,
            zone=zone,
            action=action,
            target="native-ssh-gateway",
            payload=payload,
        )

    sftp_av_scanner = SFTPAVScanner()
    db_wire_proxy = DatabaseWireProxyManager(audit_service=audit_service)
    ot_l7_proxy = OTProtocolProxyManager(audit_service=audit_service)
    kms_manager = KMSAutoUnsealManager(
        provider=cfg.kms_provider,
        key_id=cfg.kms_key_id,
        endpoint=cfg.kms_endpoint,
        token=cfg.kms_token,
        transit_mount=cfg.kms_transit_mount,
        pkcs11_library=cfg.kms_pkcs11_library,
        pkcs11_slot=cfg.kms_pkcs11_slot,
        master_key_b64=cfg.master_key,
        verify_ssl=cfg.verify_ssl,
        fips_mode=cfg.fips_mode,
    )
    fleet_store = FleetStore(
        crypto=crypto,
        strict_persistent=strict_persistent,
        verify_ssl=cfg.verify_ssl,
    )
    solution_lead_store = SolutionLeadStore(strict_persistent=strict_persistent)
    blueprint_store = OnboardingBlueprintStore(strict_persistent=strict_persistent)
    lab_store = LabEnvironmentStore(strict_persistent=strict_persistent)
    concierge_store = ConciergeStore()
    concierge_orchestrator = ConciergeOrchestrator(concierge_store)
    native_ssh_gateway = NativeSSHGateway(
        host=cfg.native_ssh_gateway_host,
        port=cfg.native_ssh_gateway_port,
        default_zone=active_pack.safe_mode_zones[0],
        extra_rules=sentinel_profile.extra_rules,
        extra_high_criticality_zones=sentinel_profile.high_criticality_zones,
        extra_ot_zones=sentinel_profile.safe_mode_zones,
        audit_callback=_ssh_audit_cb,
        auth_store=auth_store,
        single_use_store=single_use,
        asset_store=asset_store,
        vault_store=vault_store,
        ssh_ca=ssh_ca,
        policy_store=policy_store,
        workflow_store=workflow_store,
        storage_service=storage_service,
        host_key_store=host_key_store,
        sftp_av_scanner=sftp_av_scanner,
        sandbox_fallback_enabled=cfg.effective_sandbox_fallback,
        production_mode=cfg.production_mode,
    )
    rotator = CredentialRotator(
        vault_store=vault_store,
        audit_service=audit_service,
        ssh_ca=ssh_ca,
        postgres_target_dsn=cfg.postgres_target_dsn,
        asset_store=asset_store,
        verify_ssl=cfg.verify_ssl,
        production_mode=cfg.production_mode,
    )
    login_limiter = LoginRateLimiter(
        redis_url=cfg.redis_url,
        max_attempts=cfg.login_max_attempts,
        window_seconds=cfg.login_window_seconds,
        strict_persistent=strict_persistent,
    )
    edge_store = EdgeNodeStore(strict_persistent=strict_persistent)
    edge_broker = EdgeTunnelBroker()
    scim_store = SCIMStore(strict_persistent=strict_persistent)
    importer_service = AssetImporterService(
        asset_store=asset_store,
        strict_persistent=strict_persistent,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        try:
            await store.start()
            await store.ensure_schema()
            await store.seed_if_empty(organization=cfg.organization_name)
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] Startup search schema/seed skipped: {exc}")

        pool = getattr(store, "_pool", None)
        if pool is not None and not hasattr(pool, "assert_awaited_once"):
            auth_store.attach_pool(pool)
            totp_manager.attach_pool(pool)
            asset_store.attach_pool(pool)
            vault_store.attach_pool(pool)
            single_use.attach_pool(pool)
            storage_service.attach_pool(pool)
            board_store.attach_pool(pool)
            workflow_store.attach_pool(pool)
            policy_store.attach_pool(pool)
            mcp_oauth.attach_pool(pool)
            audit_service.attach_pool(pool)
            rotator.attach_pool(pool)
            koko_verifier.attach_pool(pool)
            sequence_monitor.vector_guard.attach_pool(pool)
            operator_copilot.attach_pool(pool)
            host_key_store.attach_pool(pool)
            runtime_settings.attach_pool(pool)
            edge_store.attach_pool(pool)
            scim_store.attach_pool(pool)
            importer_service.attach_pool(pool)
            fleet_store.attach_pool(pool)
            solution_lead_store.attach_pool(pool)
            blueprint_store.attach_pool(pool)
            lab_store.attach_pool(pool)
            concierge_store.attach_pool(pool)
            if hasattr(ticket_provider, "attach_pool"):
                ticket_provider.attach_pool(pool)  # type: ignore[attr-defined]

            try:
                from onepam.routes.packs import load_persisted_sector_pack

                persisted_pack_id = await load_persisted_sector_pack(pool)
                if persisted_pack_id and persisted_pack_id != _app.state.airlock.active_pack.id:
                    restored_pack = load_sector_pack(persisted_pack_id)
                    restored_profile = build_sentinel_profile(restored_pack)
                    cfg.sector_pack = restored_pack.id
                    cfg.ot_zones = list(restored_pack.safe_mode_zones)
                    asset_store.apply_sector_pack(restored_pack)
                    graph_engine.configure_sector_zones(
                        high_risk_zones=restored_pack.high_risk_zones,
                        approval_zone_prefixes=restored_pack.approval_zone_prefixes,
                    )
                    audit_service.attach_compliance_controls(restored_pack.compliance_controls)
                    native_ssh_gateway.default_zone = restored_pack.safe_mode_zones[0]
                    native_ssh_gateway.extra_rules = restored_profile.extra_rules
                    native_ssh_gateway.extra_high_criticality_zones = (
                        restored_profile.high_criticality_zones
                    )
                    native_ssh_gateway.extra_ot_zones = restored_profile.safe_mode_zones
                    _app.state.airlock.active_pack = restored_pack
                    _app.state.airlock.sentinel_profile = restored_profile
            except Exception as exc:  # noqa: BLE001
                _logger.warning(
                    f"[onepam-api] Startup persisted sector pack restore skipped: {exc}"
                )

        startup_steps = (
            ("runtime_settings", runtime_settings.ensure_schema_and_load(cfg)),
            (
                "auth_store",
                auth_store.ensure_schema_and_seed(**cfg.account_seed_kwargs()),
            ),
            ("totp_manager", totp_manager.ensure_schema()),
            ("ssh_ca", ssh_ca.ensure_loaded()),
            ("asset_store", asset_store.ensure_schema_and_seed()),
            ("vault_store", vault_store.ensure_schema_and_load()),
            ("single_use", single_use.ensure_schema_and_load()),
            ("storage_service", storage_service.ensure_schema_and_load()),
            ("board_store", board_store.ensure_schema_and_seed()),
            ("workflow_store", workflow_store.ensure_schema_and_seed()),
            ("policy_store", policy_store.ensure_schema_and_load()),
            ("mcp_oauth", mcp_oauth.ensure_schema_and_load()),
            ("audit_service", audit_service.ensure_loaded_or_seed()),
            ("rotator", rotator.ensure_schema()),
            ("koko_verifier", koko_verifier.ensure_schema_and_load()),
            ("vector_guard", sequence_monitor.vector_guard.ensure_seeded_pgvector()),
            ("operator_copilot", operator_copilot.ensure_seeded_pgvector()),
            ("edge_store", edge_store.ensure_schema_and_load()),
            ("scim_store", scim_store.ensure_schema_and_load()),
            ("importer_service", importer_service.ensure_schema_and_load()),
            ("fleet_store", fleet_store.ensure_schema_and_load()),
            ("solution_lead_store", solution_lead_store.ensure_schema_and_load()),
            ("blueprint_store", blueprint_store.ensure_schema_and_load()),
            ("lab_store", lab_store.ensure_schema_and_load()),
            ("concierge_store", concierge_store.ensure_schema_and_load()),
            *(
                (("ticket_provider", ticket_provider.ensure_schema_and_seed()),)  # type: ignore[attr-defined]
                if hasattr(ticket_provider, "ensure_schema_and_seed")
                else ()
            ),
        )
        for step_name, coro in startup_steps:
            try:
                res = await coro
                if step_name == "runtime_settings" and isinstance(res, list) and res:
                    await runtime_settings.apply_hot_reload(
                        _app.state.airlock,
                        res,
                        app=_app,
                        start_shipper=False,
                    )
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] Startup {step_name} skipped: {exc}")

        graph_engine.materialize_from_stores(
            asset_store=asset_store,
            vault_store=vault_store,
            policy_store=policy_store,
            workflow_store=workflow_store,
        )
        rewire_installed_seed_packs(_app.state.airlock)

        def _on_graph_invalidation(_reason: str) -> None:
            graph_engine.materialize_from_stores(
                asset_store=asset_store,
                vault_store=vault_store,
                policy_store=policy_store,
                workflow_store=workflow_store,
            )
            rewire_installed_seed_packs(_app.state.airlock)

        graph_sub_task = start_graph_invalidation_subscriber(cfg.redis_url, _on_graph_invalidation)

        async def _jit_expiry_loop() -> None:
            while True:
                await asyncio.sleep(30)
                try:
                    await workflow_store.escalate_overdue_requests()
                    await workflow_store.reap_expired_grants(
                        koko_active_sessions=_app.state.airlock.koko_active_sessions,
                        koko_kill_queue=_app.state.airlock.koko_kill_queue,
                        active_session_guards=_app.state.airlock.active_session_guards,
                        active_session_closers=_app.state.airlock.active_session_closers,
                        vault_store=_app.state.airlock.vault_store,
                    )
                except asyncio.CancelledError:
                    raise
                except Exception as exc:  # noqa: BLE001
                    _logger.warning(f"[onepam-jit] Reaper error: {exc}")

        jit_reaper_task = asyncio.create_task(_jit_expiry_loop(), name="onepam-jit-reaper")
        telemetry_shipper.start()
        if cfg.native_ssh_gateway_enabled:
            await native_ssh_gateway.start()

        try:
            yield
        finally:
            for bg_task in (graph_sub_task, jit_reaper_task):
                if bg_task is not None and not bg_task.done():
                    bg_task.cancel()
                    with suppress(asyncio.CancelledError):
                        await bg_task
            try:
                await db_wire_proxy.stop_all()
                await ot_l7_proxy.stop_all()
                if cfg.native_ssh_gateway_enabled:
                    await native_ssh_gateway.stop()
                await telemetry_shipper.stop()
                await store.close()
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-api] Shutdown cleanup skipped: {exc}")

    app = FastAPI(
        title=cfg.brand_name,
        description=(
            f"{cfg.tagline}\n\n"
            "**Guides & Discovery:**\n"
            "- Machine-readable platform manifest: `GET /api/v1/capabilities`\n"
            "- Deployment metadata & locales: `GET /api/v1/meta`\n"
            "- Health & PostgreSQL/Redis readiness: `GET /api/health`\n"
            "- Full User, Admin & Developer Documentation: `README.md`, `CAPABILITIES.md`, and `wiki/Home.md`"
        ),
        version=__version__,
        openapi_tags=[
            {"name": "system", "description": "Health, deployment metadata, HA status, and `/api/v1/capabilities` manifest."},
            {"name": "workflows-jit", "description": "Draw.io ITIL Process Builder compiler/validator, Watch Live run states, multi-stage Approval Groups, 6-gate provisioning, Delivery Outbox, Close-Out, and Ticket Desk."},
            {"name": "assets-vault", "description": "OT/IT asset hierarchy (`ltree`), envelope vault, target-first credential rotation, and Bundled Multi-Asset Vendor Airlock shares."},
            {"name": "sessions", "description": "Live session monitoring, OT-Safe Soft-Freeze, window extensions, Emergency Stop, and recorded transcript history."},
            {"name": "gateways", "description": "Layer-7 OT industrial proxy (Modbus/DNP3/OPC-UA/IEC 61850), HTTPS OT portal proxy, Historian SQL, and DB wire proxy."},
            {"name": "sentinel", "description": "Active 3-Tier AI Sentinel evaluation, de-obfuscation, and OT Soft-Exit controls."},
            {"name": "audits", "description": "Tamper-evident SHA-256 hash chain verification, CDT Merkle batches, and regulatory compliance exports."},
            {"name": "admin", "description": "Encrypted runtime settings (AI providers, Email Bus, SIEM/CDT), diagnostics, CA certs, and 5-Lab Manager."},
        ],
        lifespan=lifespan,
    )

    @app.exception_handler(ControlPlaneStorageError)
    async def _handle_control_plane_storage_error(
        _request: Request,
        exc: ControlPlaneStorageError,
    ) -> JSONResponse:
        _logger.error(
            f"[onepam-api] Fail-closed persistent storage error: {exc}",
            subsystem=exc.subsystem,
            operation=exc.operation,
        )
        return JSONResponse(
            status_code=503,
            content={
                "detail": "Control-plane persistent storage unavailable",
                "subsystem": exc.subsystem,
            },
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
        telemetry_shipper=telemetry_shipper,
        ticket_provider=ticket_provider,
        active_pack=active_pack,
        sentinel_profile=sentinel_profile,
        https_ot_proxy=https_ot_proxy,
        native_ssh_gateway=native_ssh_gateway,
        historian_proxy=historian_proxy,
        runtime_settings=runtime_settings,
        host_key_store=host_key_store,
        ssh_ca=ssh_ca,
        edge_store=edge_store,
        edge_broker=edge_broker,
        scim_store=scim_store,
        importer_service=importer_service,
        sftp_av_scanner=sftp_av_scanner,
        db_wire_proxy=db_wire_proxy,
        ot_l7_proxy=ot_l7_proxy,
        kms_manager=kms_manager,
        fleet_store=fleet_store,
        solution_lead_store=solution_lead_store,
        notification_service=notification_service,
        concierge_store=concierge_store,
        concierge_orchestrator=concierge_orchestrator,
        blueprint_store=blueprint_store,
        lab_store=lab_store,
    )

    app.add_middleware(SecurityHeadersMiddleware, hsts_enabled=cfg.hsts_enabled)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=cfg.allowed_hosts)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-Requested-With",
            "X-Airlock-Bootstrap-Token",
        ],
    )

    app.include_router(system_router)
    app.include_router(setup_router)
    app.include_router(admin_router)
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
    app.include_router(rdp_ws_router)
    app.include_router(packs_router)
    app.include_router(gateways_router)
    app.include_router(edge_router)
    app.include_router(scim_router)
    app.include_router(importers_router)
    app.include_router(fips_router)
    app.include_router(fleet_router)
    app.include_router(solutions_router)
    app.include_router(concierge_router)
    app.include_router(labs_router)
    configure_opentelemetry(app, cfg)

    return app
