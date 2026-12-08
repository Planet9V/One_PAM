"""Multiplexed reverse-tunnel WebSocket broker and local TCP forwarder for ``airlock-edge``."""

from __future__ import annotations

import asyncio
import contextlib
import uuid
from collections.abc import AsyncIterator
from typing import Any

from fastapi import WebSocket

from onepam.core.logging import get_logger
from onepam.edge.protocol import EdgeFrame

_logger = get_logger(__name__)


class EdgeTunnelStream:
    """Async bidirectional stream proxied over an outbound ``airlock-edge`` WebSocket."""

    def __init__(
        self,
        *,
        broker: EdgeTunnelBroker,
        node_id: str,
        stream_id: str,
        recv_queue: asyncio.Queue[bytes | None],
        ws: WebSocket,
    ) -> None:
        self._broker = broker
        self.node_id = node_id
        self.stream_id = stream_id
        self._recv_queue = recv_queue
        self._ws = ws
        self._closed = False

    async def read(self) -> bytes:
        """Read the next payload chunk or return ``b""`` on stream EOF."""
        chunk = await self._recv_queue.get()
        if chunk is None:
            return b""
        return chunk

    async def write(self, data: bytes) -> None:
        """Send raw TCP payload bytes over the multiplexed edge tunnel."""
        if self._closed or not data:
            return
        frame = EdgeFrame.encode_data(stream_id=self.stream_id, payload=data)
        await self._broker._send_frame(self.node_id, self._ws, frame)

    async def close(self) -> None:
        """Close the tunneled stream cleanly on both broker and edge sides."""
        if self._closed:
            return
        self._closed = True
        with contextlib.suppress(Exception):
            await self._broker._send_frame(
                self.node_id,
                self._ws,
                EdgeFrame(type="stream_close", stream_id=self.stream_id, reason="closed"),
            )
        self._broker._cleanup_stream(self.node_id, self.stream_id)


class EdgeTunnelBroker:
    """Maintains live outbound ``airlock-edge`` sockets and multiplexes target TCP streams."""

    def __init__(self) -> None:
        self._connections: dict[str, WebSocket] = {}
        self._send_locks: dict[str, asyncio.Lock] = {}
        self._pending_opens: dict[tuple[str, str], asyncio.Future[None]] = {}
        self._stream_queues: dict[tuple[str, str], asyncio.Queue[bytes | None]] = {}

    def online_node_ids(self) -> set[str]:
        """Return identifiers of all edge nodes with active WebSocket tunnels."""
        return set(self._connections.keys())

    def active_stream_count(self, node_id: str) -> int:
        """Return count of currently open multiplexed streams for ``node_id``."""
        return sum(1 for nid, _sid in self._stream_queues if nid == node_id)

    def register_connection(self, node_id: str, ws: WebSocket) -> None:
        """Attach an authenticated ``airlock-edge`` WebSocket connection."""
        self._connections[node_id] = ws
        self._send_locks.setdefault(node_id, asyncio.Lock())

    def unregister_connection(self, node_id: str, ws: WebSocket | None = None) -> None:
        """Detach ``ws`` for ``node_id`` and terminate any active streams on that tunnel."""
        current = self._connections.get(node_id)
        if ws is not None and current is not ws:
            return
        self._connections.pop(node_id, None)
        for key in list(self._pending_opens.keys()):
            if key[0] == node_id:
                fut = self._pending_opens.pop(key)
                if not fut.done():
                    fut.set_exception(ConnectionError(f"Edge tunnel '{node_id}' disconnected"))
        for key in list(self._stream_queues.keys()):
            if key[0] == node_id:
                q = self._stream_queues.pop(key)
                with contextlib.suppress(asyncio.QueueFull):
                    q.put_nowait(None)

    async def disconnect_node(self, node_id: str, *, reason: str = "revoked") -> bool:
        """Push an explicit revoke frame (best-effort) and close the edge WebSocket."""
        ws = self._connections.get(node_id)
        if ws is None:
            return False
        with contextlib.suppress(Exception):
            await self._send_frame(node_id, ws, EdgeFrame(type="revoke", reason=reason))
        with contextlib.suppress(Exception):
            await ws.close(code=4003, reason=reason)
        self.unregister_connection(node_id, ws)
        return True

    async def _send_frame(self, node_id: str, ws: WebSocket, frame: EdgeFrame) -> None:
        lock = self._send_locks.setdefault(node_id, asyncio.Lock())
        async with lock:
            await ws.send_text(frame.model_dump_json())

    def _cleanup_stream(self, node_id: str, stream_id: str) -> None:
        self._pending_opens.pop((node_id, stream_id), None)
        q = self._stream_queues.pop((node_id, stream_id), None)
        if q is not None:
            with contextlib.suppress(asyncio.QueueFull):
                q.put_nowait(None)

    def handle_incoming_frame(self, node_id: str, raw_text: str) -> EdgeFrame:
        """Process a frame received from an ``airlock-edge`` connector."""
        frame = EdgeFrame.model_validate_json(raw_text)
        key = (node_id, frame.stream_id)
        if frame.type == "stream_opened":
            fut = self._pending_opens.get(key)
            if fut is not None and not fut.done():
                fut.set_result(None)
        elif frame.type == "stream_error":
            fut = self._pending_opens.get(key)
            err = RuntimeError(frame.reason or "Edge stream open failed")
            if fut is not None and not fut.done():
                fut.set_exception(err)
            self._cleanup_stream(node_id, frame.stream_id)
        elif frame.type == "stream_data":
            q = self._stream_queues.get(key)
            if q is not None:
                with contextlib.suppress(asyncio.QueueFull):
                    q.put_nowait(frame.decode_bytes())
        elif frame.type == "stream_close":
            q = self._stream_queues.get(key)
            if q is not None:
                with contextlib.suppress(asyncio.QueueFull):
                    q.put_nowait(None)
            self._cleanup_stream(node_id, frame.stream_id)
        return frame

    async def open_tcp_tunnel(
        self,
        node_id: str,
        target_host: str,
        target_port: int,
        *,
        timeout: float = 10.0,
    ) -> EdgeTunnelStream:
        """Open a multiplexed TCP stream through the connected edge node."""
        ws = self._connections.get(node_id)
        if ws is None:
            raise ConnectionError(f"Edge node '{node_id}' is offline")

        stream_id = f"st-{uuid.uuid4().hex[:12]}"
        loop = asyncio.get_running_loop()
        open_fut: asyncio.Future[None] = loop.create_future()
        recv_queue: asyncio.Queue[bytes | None] = asyncio.Queue(maxsize=256)
        key = (node_id, stream_id)
        self._pending_opens[key] = open_fut
        self._stream_queues[key] = recv_queue

        try:
            await self._send_frame(
                node_id,
                ws,
                EdgeFrame(
                    type="open_stream",
                    stream_id=stream_id,
                    target_host=target_host,
                    target_port=target_port,
                ),
            )
            await asyncio.wait_for(open_fut, timeout=timeout)
        except Exception:
            self._cleanup_stream(node_id, stream_id)
            raise

        return EdgeTunnelStream(
            broker=self,
            node_id=node_id,
            stream_id=stream_id,
            recv_queue=recv_queue,
            ws=ws,
        )

    @contextlib.asynccontextmanager
    async def open_local_tcp_forwarder(
        self,
        node_id: str,
        target_host: str,
        target_port: int,
        *,
        timeout: float = 10.0,
    ) -> AsyncIterator[tuple[str, int]]:
        """Bind a transient loopback listener forwarding TCP traffic over ``airlock-edge``."""
        active_tasks: set[asyncio.Task[Any]] = set()

        async def _handle_local_client(
            reader: asyncio.StreamReader,
            writer: asyncio.StreamWriter,
        ) -> None:
            stream: EdgeTunnelStream | None = None
            try:
                stream = await self.open_tcp_tunnel(
                    node_id,
                    target_host,
                    target_port,
                    timeout=timeout,
                )

                async def _up() -> None:
                    while True:
                        chunk = await reader.read(8192)
                        if not chunk:
                            break
                        await stream.write(chunk)

                async def _down() -> None:
                    while True:
                        chunk = await stream.read()
                        if not chunk:
                            break
                        writer.write(chunk)
                        await writer.drain()

                done, pending = await asyncio.wait(
                    [
                        asyncio.create_task(_up()),
                        asyncio.create_task(_down()),
                    ],
                    return_when=asyncio.FIRST_COMPLETED,
                )
                for task in pending:
                    task.cancel()
                    with contextlib.suppress(asyncio.CancelledError):
                        await task
                for task in done:
                    with contextlib.suppress(Exception):
                        await task
            except Exception as exc:  # noqa: BLE001
                _logger.warning(f"[onepam-edge] Local forwarder error for {node_id}: {exc}")
            finally:
                if stream is not None:
                    await stream.close()
                with contextlib.suppress(Exception):
                    writer.close()
                    await writer.wait_closed()

        def _spawn(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
            task = asyncio.create_task(_handle_local_client(reader, writer))
            active_tasks.add(task)
            task.add_done_callback(active_tasks.discard)

        server = await asyncio.start_server(_spawn, host="127.0.0.1", port=0)
        sockets = server.sockets or []
        port = int(sockets[0].getsockname()[1]) if sockets else 0
        try:
            yield ("127.0.0.1", port)
        finally:
            server.close()
            await server.wait_closed()
            for task in list(active_tasks):
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await task
