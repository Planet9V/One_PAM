"""Serial RS-232/RS-485 & Telnet RFC 2217 Console Bridge for Substation RTUs/Relays."""

from __future__ import annotations

import asyncio
from contextlib import suppress
from typing import Any

from onepam.core.logging import get_logger
from onepam.sentinel.deobfuscator import evaluate_tier1a
from onepam.sentinel.session_guard import SessionGuardStateMachine, is_ot_zone

_logger = get_logger(__name__)

# Telnet & RFC 2217 protocol byte constants
IAC = 255
DONT = 254
DO = 253
WONT = 252
WILL = 251
SB = 250
SE = 240
COM_PORT_OPTION = 44  # RFC 2217


class RFC2217Codec:
    """Minimal stateless codec stripping/handling Telnet IAC and RFC 2217 COM-PORT frames."""

    @staticmethod
    def build_baud_rate_command(baud_rate: int = 9600) -> bytes:
        """Build RFC 2217 SET-BAUDRATE subnegotiation frame (Client->Server cmd 1)."""
        payload = baud_rate.to_bytes(4, "big")
        return bytes([IAC, SB, COM_PORT_OPTION, 1]) + payload + bytes([IAC, SE])

    @staticmethod
    def build_do_com_port() -> bytes:
        """Build initial Telnet IAC WILL COM-PORT-OPTION handshake."""
        return bytes([IAC, WILL, COM_PORT_OPTION])

    @staticmethod
    def strip_telnet_control(raw: bytes) -> tuple[str, list[bytes]]:
        """Separate clean ASCII serial console text from Telnet/RFC2217 IAC commands."""
        text_bytes = bytearray()
        negotiations: list[bytes] = []
        idx = 0
        length = len(raw)
        while idx < length:
            byte = raw[idx]
            if byte != IAC:
                text_bytes.append(byte)
                idx += 1
                continue
            if idx + 1 >= length:
                break
            cmd = raw[idx + 1]
            if cmd == IAC:
                text_bytes.append(IAC)
                idx += 2
            elif cmd in (WILL, WONT, DO, DONT):
                end = min(length, idx + 3)
                negotiations.append(raw[idx:end])
                idx = end
            elif cmd == SB:
                se_idx = raw.find(bytes([IAC, SE]), idx + 2)
                if se_idx == -1:
                    negotiations.append(raw[idx:])
                    break
                negotiations.append(raw[idx : se_idx + 2])
                idx = se_idx + 2
            else:
                idx += 2
        return text_bytes.decode("utf-8", errors="replace"), negotiations


class SerialConsoleBridge:
    """Async Sentinel-gated bridge to RFC 2217 / raw TCP serial terminal servers."""

    def __init__(
        self,
        *,
        host: str = "",
        port: int = 2217,
        baud_rate: int = 9600,
        zone: str = "ot-substation",
        timeout_seconds: float = 5.0,
        extra_rules: tuple[Any, ...] = (),
        extra_high_criticality_zones: tuple[str, ...] = (),
        extra_ot_zones: tuple[str, ...] = (),
    ) -> None:
        self.host = host.strip()
        self.port = port
        self.baud_rate = baud_rate
        self.zone = zone
        self.timeout_seconds = timeout_seconds
        self.extra_rules = extra_rules
        self.extra_high_criticality_zones = extra_high_criticality_zones
        self.extra_ot_zones = extra_ot_zones
        self._reader: asyncio.StreamReader | None = None
        self._writer: asyncio.StreamWriter | None = None
        self.guard = SessionGuardStateMachine(
            session_id=f"serial-{host or 'sim'}",
            zone=zone,
            operator=host or "serial-operator",
            active_extra_zones=extra_ot_zones,
        )

    @property
    def connected(self) -> bool:
        """Return True when backed by an open TCP/RFC2217 terminal server socket."""
        return self._writer is not None

    async def connect(self) -> bool:
        """Open TCP connection and negotiate RFC 2217 baud rate when host is set."""
        if not self.host:
            return False
        try:
            self._reader, self._writer = await asyncio.wait_for(
                asyncio.open_connection(self.host, self.port),
                timeout=self.timeout_seconds,
            )
            self._writer.write(RFC2217Codec.build_do_com_port())
            self._writer.write(RFC2217Codec.build_baud_rate_command(self.baud_rate))
            await self._writer.drain()
            return True
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-serial] Connect failed for {self.host}:{self.port}: {exc}")
            self._reader = None
            self._writer = None
            return False

    async def send_command(self, command: str) -> dict[str, Any]:
        """Evaluate console command via Sentinel + OT Soft-Exit and forward if allowed."""
        ot_active = is_ot_zone(self.zone, extra_zones=self.extra_ot_zones)
        assessment, _, _ = evaluate_tier1a(
            command,
            zone=self.zone,
            break_glass_safe_mode=ot_active,
            extra_rules=self.extra_rules,
            extra_high_criticality_zones=self.extra_high_criticality_zones,
            extra_ot_zones=self.extra_ot_zones,
        )
        if assessment.recommended_action in {"STEP_UP", "AUTO_KILL"}:
            transition = self.guard.evaluate_command(
                risk_score=assessment.risk_score,
                action=assessment.recommended_action,
                reason="; ".join(assessment.reasons),
            )
            return {
                "allowed": False,
                "action": transition.action,
                "guard_state": transition.phase,
                "response": (
                    f"[sentinel:{transition.phase}] Serial command held: "
                    + "; ".join(assessment.reasons)
                ),
            }

        if self._writer is not None and self._reader is not None:
            self._writer.write((command.rstrip("\r\n") + "\r\n").encode("utf-8"))
            await self._writer.drain()
            try:
                raw = await asyncio.wait_for(self._reader.read(4096), timeout=1.5)
                text, _ = RFC2217Codec.strip_telnet_control(raw)
                return {
                    "allowed": True,
                    "action": assessment.recommended_action,
                    "guard_state": self.guard.phase,
                    "response": text,
                }
            except TimeoutError:
                return {
                    "allowed": True,
                    "action": assessment.recommended_action,
                    "guard_state": self.guard.phase,
                    "response": "",
                }

        # Deterministic offline/sandbox simulation response for RTAC/Relay diagnostics
        clean = command.strip().upper()
        if clean in {"STA", "STATUS", "SHOW"}:
            sim = f"SEL-451 RELAY {self.zone.upper()} OK | 52A=CLOSED | FREQ=60.00HZ"
        else:
            sim = f"[serial-sandbox:{self.zone}] > {command.strip()}"
        return {
            "allowed": True,
            "action": assessment.recommended_action,
            "guard_state": self.guard.phase,
            "response": sim,
        }

    async def close(self) -> None:
        """Close the serial terminal server socket cleanly."""
        if self._writer is not None:
            self._writer.close()
            with suppress(Exception):
                await self._writer.wait_closed()
        self._writer = None
        self._reader = None
