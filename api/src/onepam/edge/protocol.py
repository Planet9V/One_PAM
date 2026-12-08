"""JSON-framed multiplexed tunnel protocol for outbound-only ``airlock-edge`` connectors."""

from __future__ import annotations

import base64
from typing import Literal

from pydantic import BaseModel, Field

EdgeFrameType = Literal[
    "hello",
    "heartbeat",
    "open_stream",
    "stream_opened",
    "stream_error",
    "stream_data",
    "stream_close",
    "revoke",
]


class EdgeFrame(BaseModel):
    """Envelope sent in both directions over an outbound ``airlock-edge`` WebSocket."""

    type: EdgeFrameType
    stream_id: str = ""
    target_host: str = ""
    target_port: int = 0
    data_b64: str = ""
    reason: str = ""
    agent_version: str = ""
    capabilities: list[str] = Field(default_factory=list)

    def decode_bytes(self) -> bytes:
        """Decode base64 payload bytes for ``stream_data`` frames."""
        if not self.data_b64:
            return b""
        return base64.b64decode(self.data_b64.encode("ascii"))

    @classmethod
    def encode_data(cls, *, stream_id: str, payload: bytes) -> EdgeFrame:
        """Construct a ``stream_data`` frame carrying raw TCP bytes encoded as base64."""
        return cls(
            type="stream_data",
            stream_id=stream_id,
            data_b64=base64.b64encode(payload).decode("ascii"),
        )
