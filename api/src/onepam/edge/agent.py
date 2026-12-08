"""Outbound-only ``airlock-edge`` connector daemon dialing Airlock over TLS/WebSocket."""

from __future__ import annotations

import asyncio
import contextlib
import ipaddress
import os
from collections.abc import Awaitable, Callable
from typing import Any

from onepam import __version__
from onepam.ai.providers import build_ssl_context
from onepam.core.logging import get_logger
from onepam.edge.protocol import EdgeFrame

_logger = get_logger(__name__)


class AirlockEdgeAgent:
    """Runs inside segmented OT zones and dials outbound to the Airlock control plane."""

    def __init__(
        self,
        *,
        node_id: str,
        token: str,
        control_plane_url: str,
        allowed_cidrs: list[str] | None = None,
        verify_ssl: bool = True,
        capabilities: list[str] | None = None,
        heartbeat_interval: float = 15.0,
    ) -> None:
        self.node_id = node_id.strip()
        self.token = token.strip()
        self.control_plane_url = control_plane_url.strip().rstrip("/")
        self.allowed_cidrs = [c.strip() for c in (allowed_cidrs or []) if c.strip()]
        self.verify_ssl = verify_ssl
        self.capabilities = list(
            capabilities
            or ["tcp-tunnel", "ssh", "rdp", "serial", "https", "historian"]
        )
        self.heartbeat_interval = max(1.0, heartbeat_interval)
        self.revoked = False

    def build_ws_url(self) -> str:
        """Convert HTTP(S) or WS(S) base URL into ``/ws/edge/{node_id}`` URL."""
        base = self.control_plane_url
        if base.startswith("https://"):
            base = "wss://" + base[len("https://") :]
        elif base.startswith("http://"):
            base = "ws://" + base[len("http://") :]
        if base.endswith(f"/ws/edge/{self.node_id}"):
            return base
        return f"{base}/ws/edge/{self.node_id}"

    def is_target_allowed(self, target_host: str) -> bool:
        """Enforce optional CIDR / host allowlist before opening a local OT connection."""
        if not self.allowed_cidrs:
            return True
        host = target_host.strip()
        try:
            addr = ipaddress.ip_address(host)
        except ValueError:
            return any(host.lower() == entry.lower() for entry in self.allowed_cidrs)

        for entry in self.allowed_cidrs:
            try:
                net = ipaddress.ip_network(entry, strict=False)
                if addr in net:
                    return True
            except ValueError:
                if host == entry:
                    return True
        return False

    async def handle_transport(
        self,
        recv_text: Callable[[], Awaitable[str | None]],
        send_text: Callable[[str], Awaitable[None]],
    ) -> None:
        """Run the multiplexed frame loop over an abstract bidirectional text transport."""
        writers: dict[str, asyncio.StreamWriter] = {}
        reader_tasks: dict[str, asyncio.Task[Any]] = {}
        send_lock = asyncio.Lock()

        async def _safe_send(frame: EdgeFrame) -> None:
            async with send_lock:
                await send_text(frame.model_dump_json())

        await _safe_send(
            EdgeFrame(
                type="hello",
                agent_version=__version__,
                capabilities=self.capabilities,
            )
        )

        async def _heartbeat_loop() -> None:
            while True:
                await asyncio.sleep(self.heartbeat_interval)
                await _safe_send(EdgeFrame(type="heartbeat", agent_version=__version__))

        async def _pump_target_to_ws(stream_id: str, reader: asyncio.StreamReader) -> None:
            try:
                while True:
                    chunk = await reader.read(8192)
                    if not chunk:
                        break
                    await _safe_send(EdgeFrame.encode_data(stream_id=stream_id, payload=chunk))
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                _logger.warning(
                    f"[airlock-edge] Stream read error on {stream_id}: {exc}"
                )
            finally:
                with contextlib.suppress(Exception):
                    await _safe_send(
                        EdgeFrame(type="stream_close", stream_id=stream_id, reason="eof")
                    )
                writer = writers.pop(stream_id, None)
                if writer is not None:
                    with contextlib.suppress(Exception):
                        writer.close()

        hb_task = asyncio.create_task(_heartbeat_loop())
        try:
            while True:
                raw = await recv_text()
                if raw is None:
                    break
                frame = EdgeFrame.model_validate_json(raw)
                if frame.type == "revoke":
                    self.revoked = True
                    _logger.warning(
                        f"[airlock-edge] Node {self.node_id} revoked: {frame.reason}"
                    )
                    break
                if frame.type == "open_stream":
                    if not self.is_target_allowed(frame.target_host):
                        await _safe_send(
                            EdgeFrame(
                                type="stream_error",
                                stream_id=frame.stream_id,
                                reason=(
                                    f"Target host '{frame.target_host}' is outside "
                                    "allowed_cidrs policy"
                                ),
                            )
                        )
                        continue
                    try:
                        reader, writer = await asyncio.open_connection(
                            frame.target_host,
                            int(frame.target_port),
                        )
                    except Exception as exc:  # noqa: BLE001
                        await _safe_send(
                            EdgeFrame(
                                type="stream_error",
                                stream_id=frame.stream_id,
                                reason=str(exc),
                            )
                        )
                        continue
                    writers[frame.stream_id] = writer
                    await _safe_send(
                        EdgeFrame(type="stream_opened", stream_id=frame.stream_id)
                    )
                    reader_tasks[frame.stream_id] = asyncio.create_task(
                        _pump_target_to_ws(frame.stream_id, reader)
                    )
                elif frame.type == "stream_data":
                    writer = writers.get(frame.stream_id)
                    if writer is not None:
                        writer.write(frame.decode_bytes())
                        await writer.drain()
                elif frame.type == "stream_close":
                    writer = writers.pop(frame.stream_id, None)
                    if writer is not None:
                        with contextlib.suppress(Exception):
                            writer.close()
                    task = reader_tasks.pop(frame.stream_id, None)
                    if task is not None and not task.done():
                        task.cancel()
        finally:
            hb_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await hb_task
            for task in list(reader_tasks.values()):
                if not task.done():
                    task.cancel()
                    with contextlib.suppress(asyncio.CancelledError):
                        await task
            for writer in list(writers.values()):
                with contextlib.suppress(Exception):
                    writer.close()

    async def run_once(self) -> None:
        """Open a single outbound WebSocket tunnel session using ``websockets``."""
        import websockets  # noqa: PLC0415

        ws_url = self.build_ws_url()
        ssl_arg = None
        if ws_url.startswith("wss://"):
            ssl_ctx = build_ssl_context(self.verify_ssl)
            ssl_arg = ssl_ctx if ssl_ctx is not True else True

        async with websockets.connect(
            ws_url,
            additional_headers={"Authorization": f"Bearer {self.token}"},
            ssl=ssl_arg,
        ) as ws:
            async def _recv() -> str | None:
                try:
                    msg = await ws.recv()
                    return msg if isinstance(msg, str) else msg.decode("utf-8")
                except websockets.ConnectionClosed:
                    return None

            async def _send(payload: str) -> None:
                await ws.send(payload)

            await self.handle_transport(_recv, _send)

    async def run_forever(self, *, reconnect_delay: float = 5.0) -> None:
        """Continuously maintain outbound tunnel until revoked or cancelled."""
        while not self.revoked:
            try:
                await self.run_once()
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[airlock-edge] Tunnel reconnect in {reconnect_delay}s: {exc}")
            if not self.revoked:
                await asyncio.sleep(reconnect_delay)


def main() -> None:
    """CLI entrypoint for ``python -m onepam.edge.agent``."""
    node_id = os.environ.get("AIRLOCK_EDGE_NODE_ID", "").strip()
    token = os.environ.get("AIRLOCK_EDGE_TOKEN", "").strip()
    url = os.environ.get("AIRLOCK_EDGE_URL", "http://localhost:8600").strip()
    cidrs_raw = os.environ.get("AIRLOCK_EDGE_ALLOWED_CIDRS", "")
    verify_ssl = os.environ.get("AIRLOCK_EDGE_VERIFY_SSL", "true").lower() != "false"
    if not node_id or not token:
        raise SystemExit("AIRLOCK_EDGE_NODE_ID and AIRLOCK_EDGE_TOKEN are required")
    agent = AirlockEdgeAgent(
        node_id=node_id,
        token=token,
        control_plane_url=url,
        allowed_cidrs=[c.strip() for c in cidrs_raw.split(",") if c.strip()],
        verify_ssl=verify_ssl,
    )
    asyncio.run(agent.run_forever())


if __name__ == "__main__":
    main()
