"""Apache-2.0 Native `asyncssh` SSH/SFTP Bastion Gateway with real wire proxying & quarantine."""

from __future__ import annotations

import asyncio
import contextlib
import inspect
import os
import posixpath
import sys
from collections.abc import Awaitable, Callable
from types import SimpleNamespace
from typing import Any

import asyncssh
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from onepam.auth.rbac import Principal, has_permission
from onepam.core.config import get_settings
from onepam.core.crypto import EnvelopeCrypto
from onepam.gateways.sftp_quarantine import (
    AirlockSFTPQuarantineServer,
    SFTPPolicy,
    sha256_file_digest,
)
from onepam.gateways.ssh_host_keys import HostKeyStore, compute_ed25519_metadata
from onepam.koko_bridge.ssh_proxy import SSHTargetConfig, SSHTargetProxy, parse_host_port
from onepam.policies.enforcer import (
    SessionAuthorizationError,
    authorize_session_access,
    check_file_transfer_allowed,
)
from onepam.sentinel.deobfuscator import evaluate_tier1a
from onepam.sentinel.session_guard import SessionGuardStateMachine, is_ot_zone

__all__ = [
    "AirlockSFTPQuarantineServer",
    "NativeSSHGateway",
    "SFTPPolicy",
    "parse_bastion_target_username",
    "sha256_file_digest",
]


def parse_bastion_target_username(raw_username: str) -> tuple[str, str | None]:
    """Parse ``operator@asset_id`` or ``operator+asset_id`` into ``(operator, asset_id)``."""
    raw = raw_username.strip()
    for sep in ("+", "@"):
        if sep in raw:
            left, right = raw.split(sep, 1)
            if left.strip() and right.strip():
                return left.strip(), right.strip()
    return raw or "operator", None


class _AirlockSSHServer(asyncssh.SSHServer):
    """Per-connection asyncssh SSHServer enforcing Argon2id/Single-Use auth & zone RBAC."""

    def __init__(self, gateway: NativeSSHGateway) -> None:
        self._gateway = gateway
        self._username = "operator"
        self._asset_id: str | None = None
        self._conn: asyncssh.SSHServerConnection | None = None

    def connection_made(self, conn: asyncssh.SSHServerConnection) -> None:
        self._conn = conn

    def connection_lost(self, exc: Exception | None) -> None:
        _ = exc
        if self._conn is not None:
            self._gateway._conn_contexts.pop(id(self._conn), None)
            self._gateway._conn_principals.pop(id(self._conn), None)

    def begin_auth(self, username: str) -> bool:
        operator, target_asset = parse_bastion_target_username(username)
        self._username = operator
        self._asset_id = target_asset
        return True

    def password_auth_supported(self) -> bool:
        return True

    def public_key_auth_supported(self) -> bool:
        return bool(self._gateway.ssh_ca is not None)

    def _record_context(self, principal: Principal | None = None) -> None:
        if self._conn is not None:
            self._gateway._conn_contexts[id(self._conn)] = (self._username, self._asset_id)
            if principal is not None:
                self._gateway._conn_principals[id(self._conn)] = principal

    async def _resolve_auth_user(self, operator: str) -> Any | None:
        if self._gateway.auth_store is None:
            return None
        if hasattr(self._gateway.auth_store, "get_user"):
            return await self._gateway.auth_store.get_user(operator)
        return getattr(self._gateway.auth_store, "_users", {}).get(operator)

    async def _peek_single_use_token(self, password: str) -> tuple[str | None, str | None]:
        store = self._gateway.single_use_store
        if store is None:
            return None, None
        cleaned = password.removeprefix("AL-").removeprefix("JMS-")
        cached = getattr(store, "_tokens", {}).get(cleaned)
        if cached is not None:
            return str(cached.asset_id), str(cached.username)
        pool = getattr(store, "_pool", None)
        if pool is not None:
            with contextlib.suppress(Exception):
                async with pool.acquire() as conn:
                    row = await conn.fetchrow(
                        "SELECT asset_id, principal FROM pam_single_use_tokens WHERE token_id = $1",
                        cleaned,
                    )
                if row is not None:
                    return str(row["asset_id"]), str(row["principal"])
        return None, None

    async def validate_password(self, username: str, password: str) -> bool:
        """Authenticate against password_validator, SingleUseAccessManager, or AuthStore."""
        operator, target_asset = parse_bastion_target_username(username)
        self._username = operator
        if target_asset and self._asset_id is None:
            self._asset_id = target_asset

        if not password:
            return False

        if self._gateway.password_validator is not None:
            res = self._gateway.password_validator(username, password)
            if inspect.isawaitable(res):
                res = await res
            if bool(res):
                self._record_context(
                    Principal(
                        username=operator,
                        role="SystemAdmin",
                        zones=["*"],
                        mfa_verified=True,
                        authenticated=True,
                    )
                )
                return True
            return False

        if self._gateway.single_use_store is not None and password.startswith(
            ("AL-", "JMS-", "sut_")
        ):
            try:
                peek_asset, peek_user = await self._peek_single_use_token(password)
                target_asset_id = peek_asset or self._asset_id
                zone = self._gateway.resolve_zone_for_asset(target_asset_id)
                auth_user = await self._resolve_auth_user(operator)
                if auth_user is not None:
                    principal = Principal(
                        username=auth_user.username,
                        role=auth_user.role,
                        zones=list(auth_user.zones),
                        mfa_verified=True,
                        authenticated=True,
                    )
                else:
                    if peek_user and operator not in (peek_user, "operator"):
                        return False
                    principal = Principal(
                        username=peek_user or operator,
                        role="Operator",
                        zones=["*"],
                        mfa_verified=True,
                        authenticated=True,
                    )
                if not has_permission(
                    principal.role,
                    "sessions:connect",
                    zones=principal.zones,
                    target_zone=zone,
                ):
                    return False
                await authorize_session_access(
                    self._gateway._authz_state(),
                    principal,
                    zone=zone,
                    asset_id=target_asset_id,
                    action="connect",
                    protocol="ssh",
                )
                meta = await self._gateway.single_use_store.consume_token(password)
                token_asset = str(meta.get("asset_id") or "")
                if token_asset:
                    self._asset_id = token_asset
                    if token_asset != target_asset_id:
                        await authorize_session_access(
                            self._gateway._authz_state(),
                            principal,
                            zone=self._gateway.resolve_zone_for_asset(token_asset),
                            asset_id=token_asset,
                            action="connect",
                            protocol="ssh",
                        )
                self._record_context(principal)
                return True
            except SessionAuthorizationError as exc:
                print(
                    f"[onepam-ssh-gw] Single-use SSH authz denied for {operator}: {exc.reason}",
                    file=sys.stderr,
                )
                return False
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[onepam-ssh-gw] Single-use SSH auth rejected for {operator}: {exc}",
                    file=sys.stderr,
                )
                return False

        if self._gateway.auth_store is not None:
            user = await self._gateway.auth_store.verify_local_credentials(operator, password)
            if user is None:
                return False
            zone = self._gateway.resolve_zone_for_asset(self._asset_id)
            if not has_permission(
                user.role,
                "sessions:connect",
                zones=user.zones,
                target_zone=zone,
            ):
                return False
            principal = Principal(
                username=user.username,
                role=user.role,
                zones=list(user.zones),
                mfa_verified=True,
                authenticated=True,
            )
            try:
                await authorize_session_access(
                    self._gateway._authz_state(),
                    principal,
                    zone=zone,
                    asset_id=self._asset_id,
                    action="connect",
                    protocol="ssh",
                )
            except SessionAuthorizationError as exc:
                print(
                    f"[onepam-ssh-gw] SSH authz denied for {operator}: {exc.reason}",
                    file=sys.stderr,
                )
                return False
            self._record_context(principal)
            return True

        # Fail closed when no auth backing is configured
        return False


class NativeSSHGateway:
    """Lifecycle-managed native Apache-2.0 asyncssh gateway replacing jumpserver/koko."""

    def __init__(
        self,
        *,
        host: str = "127.0.0.1",
        port: int = 2222,
        default_zone: str = "ot-scada",
        extra_rules: tuple[Any, ...] = (),
        extra_high_criticality_zones: tuple[str, ...] = (),
        extra_ot_zones: tuple[str, ...] = (),
        password_validator: Callable[[str, str], Any] | None = None,
        audit_callback: Callable[[str, str, str, dict[str, Any]], Awaitable[None]] | None = None,
        auth_store: Any = None,
        single_use_store: Any = None,
        asset_store: Any = None,
        vault_store: Any = None,
        ssh_ca: Any = None,
        policy_store: Any = None,
        workflow_store: Any = None,
        storage_service: Any = None,
        host_key_store: HostKeyStore | None = None,
        sftp_policy: SFTPPolicy | None = None,
        sandbox_fallback_enabled: bool = True,
        production_mode: bool = False,
    ) -> None:
        self.host = host
        self.port = port
        self.default_zone = default_zone
        self.extra_rules = extra_rules
        self.extra_high_criticality_zones = extra_high_criticality_zones
        self.extra_ot_zones = extra_ot_zones
        self.password_validator = password_validator
        self.audit_callback = audit_callback
        self.auth_store = auth_store
        self.single_use_store = single_use_store
        self.asset_store = asset_store
        self.vault_store = vault_store
        self.ssh_ca = ssh_ca
        self.policy_store = policy_store
        self.workflow_store = workflow_store
        self.storage_service = storage_service
        self.host_key_store = host_key_store
        self.sftp_policy = sftp_policy or SFTPPolicy()
        self.sandbox_fallback_enabled = sandbox_fallback_enabled
        self.production_mode = production_mode
        self._server: asyncssh.SSHAcceptor | None = None
        self._cached_host_key_pem: str = ""
        self.host_key_fingerprint: str = ""
        self.quarantined_transfers: list[dict[str, Any]] = []
        self._conn_contexts: dict[int, tuple[str, str | None]] = {}
        self._conn_principals: dict[int, Principal] = {}

    def _authz_state(self) -> Any:
        """Build lightweight state view for ``authorize_session_access``."""
        return SimpleNamespace(
            policy_store=self.policy_store,
            workflow_store=self.workflow_store,
            asset_store=self.asset_store,
            settings=SimpleNamespace(
                auth_enforced=True,
                production_mode=self.production_mode,
            ),
        )

    @staticmethod
    def _generate_ephemeral_host_key() -> str:
        priv = Ed25519PrivateKey.generate()
        return priv.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        ).decode("utf-8")

    def resolve_zone_for_asset(self, asset_id: str | None) -> str:
        """Resolve asset zone from AssetStore or fall back to ``default_zone``."""
        if asset_id and self.asset_store is not None:
            asset = self.asset_store.get_asset(asset_id)
            if asset is not None and asset.zone:
                return str(asset.zone)
        return self.default_zone

    async def open_upstream_proxy(self, asset_id: str | None) -> SSHTargetProxy | None:
        """Connect to the downstream SSH target for ``asset_id`` when configured."""
        if not asset_id or self.asset_store is None:
            return None
        asset = self.asset_store.get_asset(asset_id)
        if asset is None or not asset.address.strip():
            return None
        host, port = parse_host_port(asset.address, default_port=22)
        if not host:
            return None

        username = "airlock-ops"
        password = ""
        if self.vault_store is not None:
            if hasattr(self.vault_store, "list_accounts_async"):
                accounts = await self.vault_store.list_accounts_async(asset_id=asset_id)
            else:
                accounts = self.vault_store.list_accounts(asset_id=asset_id)
            if accounts:
                acc = accounts[0]
                username = acc.username
                with contextlib.suppress(Exception):
                    password = await self.vault_store.reveal_secret(acc.id)

        cfg = SSHTargetConfig(
            host=host,
            port=port,
            username=username,
            password=password,
            expected_host_key_fingerprint=asset.ssh_host_key_fingerprint,
            production_mode=self.production_mode,
        )
        proxy = SSHTargetProxy(cfg)
        if await proxy.connect():
            return proxy
        return None

    async def _handle_ssh_process(self, process: asyncssh.SSHServerProcess[str]) -> None:
        """Handle exec and interactive shell streams via upstream target + Sentinel guard."""
        conn = process.channel.get_connection()
        operator, asset_id = self._conn_contexts.get(
            id(conn),
            parse_bastion_target_username(str(conn.get_extra_info("username") or "operator")),
        )
        zone = self.resolve_zone_for_asset(asset_id)
        guard = SessionGuardStateMachine(
            session_id=f"ssh-{operator}",
            zone=zone,
            operator=operator,
            active_extra_zones=self.extra_ot_zones,
        )

        upstream: SSHTargetProxy | None = None
        pump_task: asyncio.Task[None] | None = None
        try:
            command = process.command
            if command:
                verdict = await self.evaluate_session_command(
                    command=command,
                    operator=operator,
                    zone=zone,
                    guard=guard,
                )
                if not verdict["allowed"]:
                    process.stdout.write(str(verdict["output"]) + "\n")
                    process.exit(126)
                    return

                upstream = await self.open_upstream_proxy(asset_id)
                if upstream is not None and upstream.connected:
                    out = await upstream.run_command(command)
                    process.stdout.write(out + "\n")
                    process.exit(0)
                    return
                if self.sandbox_fallback_enabled:
                    process.stdout.write(str(verdict["output"]) + "\n")
                    process.exit(0)
                    return
                process.stdout.write(
                    f"[airlock-ssh] No upstream SSH target available for zone '{zone}'.\n"
                )
                process.exit(125)
                return

            # Interactive shell mode
            upstream = await self.open_upstream_proxy(asset_id)
            term_size = process.get_terminal_size()
            cols = int(term_size[0]) if term_size and term_size[0] > 0 else 100
            rows = int(term_size[1]) if term_size and term_size[1] > 0 else 28
            if upstream is not None and await upstream.open_pty(cols=cols, rows=rows):
                async def _pump_upstream() -> None:
                    while upstream is not None and upstream.has_pty:
                        chunk = await upstream.read_pty(timeout=0.1)
                        if chunk:
                            process.stdout.write(chunk)

                pump_task = asyncio.create_task(_pump_upstream())
            elif not self.sandbox_fallback_enabled and asset_id is not None:
                process.stdout.write(
                    f"[airlock-ssh] Upstream asset '{asset_id}' unreachable (fail-closed).\r\n"
                )
                process.exit(125)
                return

            async for raw_line in process.stdin:
                cmd = raw_line.strip()
                if not cmd:
                    continue
                if cmd.lower() in {"exit", "logout", "quit"}:
                    if upstream is not None and upstream.has_pty:
                        with contextlib.suppress(Exception):
                            await upstream.write_pty("exit\n")
                    process.exit(0)
                    return
                verdict = await self.evaluate_session_command(
                    command=cmd,
                    operator=operator,
                    zone=zone,
                    guard=guard,
                )
                if not verdict["allowed"]:
                    process.stdout.write("\r\n" + str(verdict["output"]) + "\r\n")
                    if verdict["terminate"]:
                        process.exit(126)
                        return
                    continue
                if upstream is not None and upstream.has_pty:
                    await upstream.write_pty(cmd + "\n")
                elif upstream is not None and upstream.connected:
                    out = await upstream.run_command(cmd)
                    process.stdout.write(out + "\r\n")
                elif self.sandbox_fallback_enabled:
                    process.stdout.write(str(verdict["output"]) + "\r\n")
                else:
                    process.stdout.write("[airlock-ssh] No upstream PTY target connected.\r\n")
                    process.exit(125)
                    return
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-ssh-gw] Session error for {operator}: {exc}", file=sys.stderr)
            with contextlib.suppress(Exception):
                process.exit(125)
        finally:
            if pump_task is not None and not pump_task.done():
                pump_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await pump_task
            if upstream is not None:
                await upstream.close()

    @property
    def running(self) -> bool:
        """Return True while the asyncssh listener is active."""
        return self._server is not None

    async def start(self) -> int:
        """Bind and start the native SSH/SFTP bastion listener; returns bound TCP port."""
        if self._server is not None:
            return self.port

        if self.host_key_store is not None:
            host_key_pem, fingerprint = await self.host_key_store.load_or_create_ed25519(
                "native-ssh-gateway"
            )
            self._cached_host_key_pem = host_key_pem
            self.host_key_fingerprint = fingerprint
        else:
            if not self._cached_host_key_pem:
                self._cached_host_key_pem = self._generate_ephemeral_host_key()
            _, self.host_key_fingerprint = compute_ed25519_metadata(self._cached_host_key_pem)
            host_key_pem = self._cached_host_key_pem

        async def _sftp_factory(
            chan: asyncssh.SSHServerChannel[Any],
        ) -> AirlockSFTPQuarantineServer:
            conn = chan.get_connection()
            operator, asset_id = self._conn_contexts.get(
                id(conn),
                parse_bastion_target_username(
                    str(conn.get_extra_info("username") or "operator")
                ),
            )
            principal = self._conn_principals.get(id(conn))
            role = principal.role if principal is not None else "Operator"
            zone = self.resolve_zone_for_asset(asset_id)
            allow_upload = self.sftp_policy.allow_upload and check_file_transfer_allowed(
                self.policy_store,
                zone=zone,
                role=role,
                direction="upload",
            )
            allow_download = self.sftp_policy.allow_download and check_file_transfer_allowed(
                self.policy_store,
                zone=zone,
                role=role,
                direction="download",
            )
            effective_policy = SFTPPolicy(
                allow_upload=allow_upload,
                allow_download=allow_download,
                max_upload_bytes=self.sftp_policy.max_upload_bytes,
                blocked_extensions=self.sftp_policy.blocked_extensions,
            )
            return AirlockSFTPQuarantineServer(
                chan,
                policy=effective_policy,
                session_id=f"sftp-{operator}-{asset_id or 'default'}",
                operator=operator,
                storage_service=self.storage_service,
                on_transfer=self.record_sftp_transfer,
                on_block=self.record_sftp_block,
            )

        self._server = await asyncssh.create_server(
            lambda: _AirlockSSHServer(self),
            self.host,
            self.port,
            server_host_keys=[asyncssh.import_private_key(host_key_pem)],
            process_factory=self._handle_ssh_process,
            sftp_factory=_sftp_factory,
        )
        sockets = self._server.sockets
        if sockets:
            self.port = int(sockets[0].getsockname()[1])
        return self.port

    async def stop(self) -> None:
        """Stop the native SSH listener cleanly."""
        if self._server is not None:
            self._server.close()
            await self._server.wait_closed()
            self._server = None
        self._conn_contexts.clear()
        self._conn_principals.clear()

    async def record_sftp_transfer(self, filename: str, sha256: str, size_bytes: int) -> None:
        """Log SFTP transfer SHA-256 quarantine evidence and invoke audit hook."""
        entry = {"filename": filename, "sha256": sha256, "size_bytes": size_bytes}
        self.quarantined_transfers.append(entry)
        if self.audit_callback is not None:
            await self.audit_callback(
                "sftp-gateway",
                self.default_zone,
                "SFTP_FILE_QUARANTINED",
                entry,
            )

    async def record_sftp_block(self, filename: str, reason: str) -> None:
        """Record blocked SFTP upload attempt in quarantine ledger and audit stream."""
        safe_name = posixpath.basename(filename)
        if self.audit_callback is not None:
            await self.audit_callback(
                "sftp-gateway",
                self.default_zone,
                "SFTP_TRANSFER_BLOCKED",
                {"filename": safe_name, "reason": reason},
            )

    async def evaluate_session_command(
        self,
        *,
        command: str,
        operator: str,
        zone: str,
        guard: SessionGuardStateMachine | None = None,
    ) -> dict[str, Any]:
        """Evaluate an SSH command via PolicyStore + Sentinel Tier-1A + OT Soft-Exit Guard."""
        if self.policy_store is not None:
            decision, rule_name = self.policy_store.evaluate_command_filters(command, zone=zone)
            if decision == "deny":
                if self.audit_callback is not None:
                    await self.audit_callback(
                        operator,
                        zone,
                        "NATIVE_SSH_POLICY_DENY",
                        {"command": command, "rule": rule_name},
                    )
                return {
                    "allowed": False,
                    "terminate": False,
                    "action": "STEP_UP",
                    "risk_score": 85,
                    "guard_state": guard.phase if guard is not None else "OBSERVE",
                    "output": f"[COMMAND FILTER ACL] Blocked by '{rule_name}'",
                }

        ot_active = is_ot_zone(zone, extra_zones=self.extra_ot_zones)
        assessment, _, transforms = evaluate_tier1a(
            command,
            zone=zone,
            break_glass_safe_mode=ot_active,
            extra_rules=self.extra_rules,
            extra_high_criticality_zones=self.extra_high_criticality_zones,
            extra_ot_zones=self.extra_ot_zones,
        )
        action = assessment.recommended_action
        guard_state = guard.phase if guard is not None else "OBSERVE"
        terminate = False
        allowed = action in {"OBSERVE", "WARN"}

        if action in {"STEP_UP", "AUTO_KILL"}:
            if guard is not None:
                transition = guard.evaluate_command(
                    risk_score=assessment.risk_score,
                    action=action,
                    reason="; ".join(assessment.reasons),
                )
                guard_state = transition.phase
                terminate = transition.allow_hard_kill
                allowed = False
            elif not ot_active and action == "AUTO_KILL":
                terminate = True
                guard_state = "EMERGENCY_STOP"
                allowed = False

        if self.audit_callback is not None and action != "OBSERVE":
            await self.audit_callback(
                operator,
                zone,
                f"NATIVE_SSH_{action}",
                {
                    "command": command,
                    "risk_score": assessment.risk_score,
                    "guard_state": guard_state,
                    "transforms": transforms,
                },
            )

        output = (
            f"[airlock-ssh:{zone}] ok: {command}"
            if allowed
            else f"[sentinel:{guard_state}] blocked ({assessment.risk_score}/100): "
            + "; ".join(assessment.reasons)
        )
        return {
            "allowed": allowed,
            "terminate": terminate,
            "action": action,
            "risk_score": assessment.risk_score,
            "guard_state": guard_state,
            "output": output,
        }


async def _serve_forever() -> None:
    import asyncpg

    from onepam.accounts.single_use import SingleUseAccessManager
    from onepam.accounts.vault import SSHCAIssuer, VaultAccountStore, build_vault_backend
    from onepam.assets.store import AssetStore
    from onepam.audits.compliance import AuditChainService
    from onepam.auth.store import AuthStore
    from onepam.packs.loader import build_sentinel_profile, load_sector_pack
    from onepam.policies.store import PolicyStore
    from onepam.storage.service import StorageService
    from onepam.workflows.store import WorkflowStore

    cfg = get_settings()
    crypto = EnvelopeCrypto(cfg.master_key)
    pack = load_sector_pack(cfg.sector_pack, pack_file=cfg.sector_pack_file)
    profile = build_sentinel_profile(pack)
    auth_store = AuthStore(crypto=crypto)
    asset_store = AssetStore()
    asset_store.apply_sector_pack(pack)
    vault_store = VaultAccountStore(backend=build_vault_backend(cfg, crypto))
    host_key_store = HostKeyStore(crypto=crypto, storage_dir=cfg.storage_dir)
    ssh_ca = SSHCAIssuer(host_key_store=host_key_store)
    single_use = SingleUseAccessManager(
        vault_store=vault_store, ssh_ca=ssh_ca, redis_url=cfg.redis_url
    )
    policy_store = PolicyStore()
    workflow_store = WorkflowStore()
    storage_service = StorageService(root_dir=cfg.storage_dir, crypto=crypto)
    audit_service = AuditChainService(signing_key=cfg.master_key)
    audit_service.attach_compliance_controls(pack.compliance_controls)

    pool = None
    if cfg.database_url:
        dsn = cfg.database_url.replace("postgresql+asyncpg://", "postgresql://")
        with contextlib.suppress(Exception):
            pool = await asyncpg.create_pool(dsn=dsn, min_size=1, max_size=3, timeout=5.0)
    if pool is not None:
        auth_store.attach_pool(pool)
        asset_store.attach_pool(pool)
        vault_store.attach_pool(pool)
        single_use.attach_pool(pool)
        policy_store.attach_pool(pool)
        workflow_store.attach_pool(pool)
        storage_service.attach_pool(pool)
        host_key_store.attach_pool(pool)
        audit_service.attach_pool(pool)
        await auth_store.ensure_schema_and_seed(
            bootstrap_username=cfg.bootstrap_admin_username,
            bootstrap_password=cfg.bootstrap_admin_password,
        )
        await asset_store.ensure_schema_and_seed()
        await vault_store.ensure_schema_and_load()
        await single_use.ensure_schema_and_load()
        await policy_store.ensure_schema_and_load()
        await workflow_store.ensure_schema_and_seed()
        await storage_service.ensure_schema_and_load()
        await audit_service.ensure_loaded_or_seed()
        await ssh_ca.ensure_loaded()
    else:
        await auth_store.ensure_schema_and_seed(
            bootstrap_username=cfg.bootstrap_admin_username,
            bootstrap_password=cfg.bootstrap_admin_password,
        )
        await asset_store.ensure_schema_and_seed()
        await vault_store.ensure_schema_and_load()
        audit_service.seed_defaults()
        await ssh_ca.ensure_loaded()

    async def _ssh_audit_cb(
        actor: str, zone: str, action: str, payload: dict[str, object]
    ) -> None:
        await audit_service.record_event(
            event_category="gateway",
            actor=actor,
            zone=zone,
            action=action,
            target="native-ssh-gateway",
            payload=payload,
        )

    bind_host = os.environ.get("AIRLOCK_NATIVE_SSH_GATEWAY_HOST", cfg.native_ssh_gateway_host)
    bind_port = int(
        os.environ.get("AIRLOCK_NATIVE_SSH_GATEWAY_PORT", str(cfg.native_ssh_gateway_port))
    )
    gw = NativeSSHGateway(
        host=bind_host,
        port=bind_port,
        default_zone=pack.safe_mode_zones[0],
        extra_rules=profile.extra_rules,
        extra_high_criticality_zones=profile.high_criticality_zones,
        extra_ot_zones=profile.safe_mode_zones,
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
        sandbox_fallback_enabled=cfg.effective_sandbox_fallback,
        production_mode=cfg.production_mode,
    )
    bound_port = await gw.start()
    print(
        f"[onepam-ssh-gw] Native Apache-2.0 asyncssh gateway listening on :{bound_port} "
        f"(host key {gw.host_key_fingerprint})"
    )
    try:
        await asyncio.Future()
    except (KeyboardInterrupt, asyncio.CancelledError):
        await gw.stop()
        if pool is not None:
            await pool.close()


if __name__ == "__main__":
    try:
        asyncio.run(_serve_forever())
    except Exception as exc:  # noqa: BLE001
        print(f"[onepam-ssh-gw] Fatal gateway error: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
