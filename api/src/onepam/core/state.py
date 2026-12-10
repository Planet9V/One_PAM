"""Application state container and FastAPI dependency accessors for Eigenia Airlock."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Annotated

from fastapi import Depends, Request

from onepam.core.config import AirlockSettings
from onepam.core.crypto import EnvelopeCrypto
from onepam.graph.engine import AccessGraphEngine
from onepam.search.store import SessionSearchStore

if TYPE_CHECKING:
    from onepam.accounts.rotator import CredentialRotator
    from onepam.accounts.single_use import SingleUseAccessManager
    from onepam.accounts.vault import SSHCAIssuer, VaultAccountStore
    from onepam.assets.store import AssetStore
    from onepam.audits.compliance import AuditChainService
    from onepam.auth.passkey import PasskeyManager
    from onepam.auth.ratelimit import LoginRateLimiter
    from onepam.auth.store import AuthStore
    from onepam.auth.totp import ReplayGuardedTOTP
    from onepam.board.store import BoardStore
    from onepam.concierge.orchestrator import ConciergeOrchestrator
    from onepam.concierge.store import ConciergeStore
    from onepam.core.kms import KMSAutoUnsealManager
    from onepam.core.runtime_settings import RuntimeSettingsStore
    from onepam.core.telemetry import TelemetryShipper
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
    from onepam.importers.service import AssetImporterService
    from onepam.koko_bridge.signatures import KoKoSignatureVerifier
    from onepam.labs.store import LabEnvironmentStore
    from onepam.mcp.oauth import MCPOAuthManager
    from onepam.notifications.service import NotificationService
    from onepam.packs.schema import SectorPack, SentinelPolicyProfile
    from onepam.policies.store import PolicyStore
    from onepam.scim.store import SCIMStore
    from onepam.sentinel.copilot import OperatorCopilot
    from onepam.sentinel.sequence_monitor import BoundedSequenceMonitor
    from onepam.sentinel.session_guard import SessionGuardStateMachine
    from onepam.solutions.store import SolutionLeadStore
    from onepam.storage.service import StorageService
    from onepam.workflows.store import WorkflowStore
    from onepam.workflows.ticketing import TicketProvider


@dataclass
class AirlockState:
    """Shared application state wired during ``create_app`` and lifespan."""

    settings: AirlockSettings
    crypto: EnvelopeCrypto
    search_store: SessionSearchStore
    graph_engine: AccessGraphEngine
    auth_store: AuthStore
    totp_manager: ReplayGuardedTOTP
    passkey_manager: PasskeyManager
    asset_store: AssetStore
    vault_store: VaultAccountStore
    single_use: SingleUseAccessManager
    storage_service: StorageService
    koko_verifier: KoKoSignatureVerifier
    board_store: BoardStore
    workflow_store: WorkflowStore
    sequence_monitor: BoundedSequenceMonitor
    operator_copilot: OperatorCopilot
    mcp_oauth: MCPOAuthManager
    audit_service: AuditChainService
    rotator: CredentialRotator
    login_limiter: LoginRateLimiter
    policy_store: PolicyStore
    koko_kill_queue: set[str] = field(default_factory=set)
    koko_registrations: list[dict[str, object]] = field(default_factory=list)
    koko_active_sessions: dict[str, dict[str, str]] = field(default_factory=dict)
    active_session_guards: dict[str, SessionGuardStateMachine] = field(default_factory=dict)
    active_session_closers: dict[str, Callable[[], Awaitable[None]]] = field(default_factory=dict)
    session_alerts: list[dict[str, object]] = field(default_factory=list)
    telemetry_shipper: TelemetryShipper | None = None
    ticket_provider: TicketProvider | None = None
    active_pack: SectorPack | None = None
    sentinel_profile: SentinelPolicyProfile | None = None
    https_ot_proxy: HTTPSOTPortalProxy | None = None
    native_ssh_gateway: NativeSSHGateway | None = None
    historian_proxy: HistorianQueryProxy | None = None
    runtime_settings: RuntimeSettingsStore | None = None
    host_key_store: HostKeyStore | None = None
    ssh_ca: SSHCAIssuer | None = None
    edge_store: EdgeNodeStore | None = None
    edge_broker: EdgeTunnelBroker | None = None
    scim_store: SCIMStore | None = None
    importer_service: AssetImporterService | None = None
    sftp_av_scanner: SFTPAVScanner | None = None
    db_wire_proxy: DatabaseWireProxyManager | None = None
    ot_l7_proxy: OTProtocolProxyManager | None = None
    kms_manager: KMSAutoUnsealManager | None = None
    fleet_store: FleetStore | None = None
    solution_lead_store: SolutionLeadStore | None = None
    notification_service: NotificationService | None = None
    concierge_store: ConciergeStore | None = None
    concierge_orchestrator: ConciergeOrchestrator | None = None
    blueprint_store: OnboardingBlueprintStore | None = None
    lab_store: LabEnvironmentStore | None = None


def get_airlock_state(request: Request) -> AirlockState:
    """Retrieve the shared ``AirlockState`` from FastAPI application state."""
    state: AirlockState = request.app.state.airlock
    return state


StateDep = Annotated[AirlockState, Depends(get_airlock_state)]
