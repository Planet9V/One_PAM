"""Live RFC 2865 RADIUS & Challenge-Response MFA client powered by ``pyrad``."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass

from pyrad.client import Client, Timeout
from pyrad.dictionary import Dictionary
from pyrad.packet import AccessAccept, AccessChallenge, AccessReject

from onepam.auth.connectors import AuthProviderConfig
from onepam.core.logging import get_logger

_logger = get_logger(__name__)

_MINIMAL_DICT_LINES = (
    "ATTRIBUTE User-Name 1 string\n"
    "ATTRIBUTE User-Password 2 string\n"
    "ATTRIBUTE NAS-Identifier 32 string\n"
    "ATTRIBUTE Reply-Message 18 string\n"
    "ATTRIBUTE State 24 octets\n"
)


@dataclass(frozen=True, slots=True)
class RADIUSAuthResult:
    """Outcome of a live UDP RADIUS Access-Request or Access-Challenge exchange."""

    status: str  # "accept" | "challenge" | "reject" | "error"
    username: str
    reply_message: str = ""
    challenge_state: str = ""


def _build_radius_dictionary() -> Dictionary:
    import io

    return Dictionary(io.StringIO(_MINIMAL_DICT_LINES))


class LiveRADIUSAuthenticator:
    """Authenticates operators via primary and failover UDP RADIUS servers using ``pyrad``."""

    def __init__(self, config: AuthProviderConfig, *, shared_secret: str) -> None:
        self.config = config
        self._secret = shared_secret.encode("utf-8")
        self._dict = _build_radius_dictionary()

    def _endpoints(self) -> list[tuple[str, int]]:
        items: list[tuple[str, int]] = []
        for raw in (self.config.endpoint, self.config.failover_endpoint):
            if not raw.strip():
                continue
            host, _, port_str = raw.strip().partition(":")
            items.append((host, int(port_str) if port_str.isdigit() else 1812))
        return items

    def _send_sync(
        self,
        *,
        username: str,
        password: str,
        challenge_state: str = "",
    ) -> RADIUSAuthResult:
        last_err = "No RADIUS endpoints configured"
        for host, port in self._endpoints():
            try:
                client = Client(
                    server=host,
                    authport=port,
                    secret=self._secret,
                    dict=self._dict,
                    retries=2,
                    timeout=3,
                )
                req = client.CreateAuthPacket(User_Name=username, NAS_Identifier="eigenia-airlock")
                req["User-Password"] = req.PwCrypt(password)
                if challenge_state:
                    req["State"] = bytes.fromhex(challenge_state)
                reply = client.SendPacket(req)
                msg_vals = reply.get("Reply-Message", [b""])
                msg = (
                    msg_vals[0].decode("utf-8", errors="ignore")
                    if isinstance(msg_vals[0], bytes)
                    else str(msg_vals[0])
                )
                if reply.code == AccessAccept:
                    return RADIUSAuthResult(status="accept", username=username, reply_message=msg)
                if reply.code == AccessChallenge:
                    state_raw = reply.get("State", [b""])[0]
                    state_hex = (
                        state_raw.hex() if isinstance(state_raw, bytes) else str(state_raw)
                    )
                    return RADIUSAuthResult(
                        status="challenge",
                        username=username,
                        reply_message=msg or "Enter Challenge OTP",
                        challenge_state=state_hex,
                    )
                if reply.code == AccessReject:
                    return RADIUSAuthResult(
                        status="reject",
                        username=username,
                        reply_message=msg or "RADIUS Access-Reject",
                    )
            except Timeout as exc:
                last_err = f"Timeout reaching RADIUS {host}:{port}: {exc}"
                _logger.warning(f"[onepam-api] {last_err}")
            except Exception as exc:  # noqa: BLE001
                last_err = f"RADIUS error on {host}:{port}: {exc}"
                _logger.warning(f"[onepam-api] {last_err}")

        return RADIUSAuthResult(status="error", username=username, reply_message=last_err)

    async def authenticate(
        self,
        *,
        username: str,
        password: str,
        challenge_state: str = "",
    ) -> RADIUSAuthResult:
        """Send UDP RADIUS Access-Request / Challenge response without blocking the event loop."""
        return await asyncio.to_thread(
            self._send_sync,
            username=username,
            password=password,
            challenge_state=challenge_state,
        )
