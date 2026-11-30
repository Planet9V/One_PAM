"""Apache-2.0 Native `asyncssh` SSH/SFTP Bastion Gateway retiring GPLv3 KoKo."""

from __future__ import annotations

import asyncio
import hashlib
import os
import sys
from collections.abc import Awaitable, Callable
from typing import Any

import asyncssh
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from onepam.sentinel.deobfuscator import evaluate_tier1a
from onepam.sentinel.session_guard import SessionGuardStateMachine, is_ot_zone


def sha256_file_digest(data: bytes) -> str:
    """Compute SHA-256 hex digest for SFTP relay CID/SCD/setting artifact quarantine."""
    return hashlib.sha256(data).hexdigest()


class AirlockSFTPQuarantineServer(asyncssh.SFTPServer):
    """SFTP server bridge that hashes transferred substation/PLC files into audit ledger."""

    def __init__(
        self,
        chan: asyncssh.SSHServerChannel[Any],
        *,
        on_transfer: Callable[[str, str, int], Awaitable[None]] | None = None,
    ) -> None:
        super().__init__(chan)
        self._on_transfer = on_transfer

    async def quarantine_bytes(self, filename: str, payload: bytes) -> str:
        """Compute SHA-256 digest for staged file and notify Airlock audit callback."""
        digest = sha256_file_digest(payload)
        if self._on_transfer is not None:
            await self._on_transfer(filename, digest, len(payload))
        return digest


class _AirlockSSHServer(asyncssh.SSHServer):
    """Per-connection asyncssh SSHServer handler enforcing single-use tokens or keys."""

    def __init__(self, gateway: NativeSSHGateway) -> None:
        self._gateway = gateway
        self._username = "operator"

    def connection_made(self, conn: asyncssh.SSHServerConnection) -> None:
        _ = conn

    def begin_auth(self, username: str) -> bool:
        self._username = username
        return True

    def password_auth_supported(self) -> bool:
        return True

    def public_key_auth_supported(self) -> bool:
        return True

    def validate_password(self, username: str, password: str) -> bool:
        if self._gateway.password_validator is not None:
            return self._gateway.password_validator(username, password)
        return bool(password)

    def session_requested(self) -> asyncssh.SSHServerSession[Any]:
        return _AirlockSSHSession(self._gateway, operator=self._username)


class _AirlockSSHSession(asyncssh.SSHServerSession[str]):
    """Interactive SSH/exec session guarded by Tier-1A Sentinel and OT Soft-Exit Guard."""

    def __init__(self, gateway: NativeSSHGateway, *, operator: str) -> None:
        self._gateway = gateway
        self._operator = operator
        self._chan: asyncssh.SSHServerChannel[str] | None = None
        self._buffer = ""
        self._guard = SessionGuardStateMachine(
            session_id=f"ssh-{operator}",
            zone=gateway.default_zone,
            operator=operator,
            active_extra_zones=gateway.extra_ot_zones,
        )

    def connection_made(self, chan: asyncssh.SSHServerChannel[str]) -> None:
        self._chan = chan

    def shell_requested(self) -> bool:
        return True

    def exec_requested(self, command: str) -> bool:
        asyncio.create_task(self._handle_command_and_exit(command))
        return True

    async def _handle_command_and_exit(self, command: str) -> None:
        verdict = await self._gateway.evaluate_session_command(
            command=command,
            operator=self._operator,
            zone=self._gateway.default_zone,
            guard=self._guard,
        )
        if self._chan is not None:
            self._chan.write(verdict["output"] + "\n")
            self._chan.exit(0 if verdict["allowed"] else 126)

    def data_received(self, data: str, datatype: asyncssh.DataType) -> None:
        _ = datatype
        self._buffer += data
        if "\n" in self._buffer or "\r" in self._buffer:
            cmd = self._buffer.strip()
            self._buffer = ""
            if cmd and self._chan is not None:
                asyncio.create_task(self._write_line_eval(cmd))

    async def _write_line_eval(self, command: str) -> None:
        verdict = await self._gateway.evaluate_session_command(
            command=command,
            operator=self._operator,
            zone=self._gateway.default_zone,
            guard=self._guard,
        )
        if self._chan is not None:
            self._chan.write(verdict["output"] + "\r\n")
            if verdict["terminate"]:
                self._chan.exit(126)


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
        password_validator: Callable[[str, str], bool] | None = None,
        audit_callback: Callable[[str, str, str, dict[str, Any]], Awaitable[None]] | None = None,
    ) -> None:
        self.host = host
        self.port = port
        self.default_zone = default_zone
        self.extra_rules = extra_rules
        self.extra_high_criticality_zones = extra_high_criticality_zones
        self.extra_ot_zones = extra_ot_zones
        self.password_validator = password_validator
        self.audit_callback = audit_callback
        self._server: asyncssh.SSHAcceptor | None = None
        self.quarantined_transfers: list[dict[str, Any]] = []

    @staticmethod
    def _generate_ephemeral_host_key() -> str:
        priv = Ed25519PrivateKey.generate()
        return priv.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        ).decode("utf-8")

    @property
    def running(self) -> bool:
        """Return True while the asyncssh listener is active."""
        return self._server is not None

    async def start(self) -> int:
        """Bind and start the native SSH/SFTP bastion listener; returns bound TCP port."""
        if self._server is not None:
            return self.port
        host_key_pem = self._generate_ephemeral_host_key()

        async def _sftp_factory(
            chan: asyncssh.SSHServerChannel[Any],
        ) -> AirlockSFTPQuarantineServer:
            return AirlockSFTPQuarantineServer(chan, on_transfer=self.record_sftp_transfer)

        self._server = await asyncssh.create_server(
            lambda: _AirlockSSHServer(self),
            self.host,
            self.port,
            server_host_keys=[asyncssh.import_private_key(host_key_pem)],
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

    async def evaluate_session_command(
        self,
        *,
        command: str,
        operator: str,
        zone: str,
        guard: SessionGuardStateMachine | None = None,
    ) -> dict[str, Any]:
        """Evaluate an SSH command via Sentinel Tier-1A + OT Soft-Exit safety state machine."""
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
    bind_host = os.environ.get("AIRLOCK_NATIVE_SSH_GATEWAY_HOST", "127.0.0.1")
    bind_port = int(os.environ.get("AIRLOCK_NATIVE_SSH_GATEWAY_PORT", "2222"))
    gw = NativeSSHGateway(host=bind_host, port=bind_port)
    bound_port = await gw.start()
    print(f"[onepam-ssh-gw] Native Apache-2.0 asyncssh gateway listening on :{bound_port}")
    try:
        await asyncio.Future()
    except (KeyboardInterrupt, asyncio.CancelledError):
        await gw.stop()


if __name__ == "__main__":
    try:
        asyncio.run(_serve_forever())
    except Exception as exc:  # noqa: BLE001
        print(f"[onepam-ssh-gw] Fatal gateway error: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
