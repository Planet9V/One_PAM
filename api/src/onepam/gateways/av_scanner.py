"""Pluggable AV & CDR file inspection hook for SFTP relay (built-in, ClamAV, ICAP)."""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import posixpath
import struct
from typing import Literal

from pydantic import BaseModel, Field

from onepam.core.logging import get_logger

_logger = get_logger(__name__)

EICAR_TEST_SIGNATURE = (
    b"X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"
)

_OT_DATA_EXTENSIONS = frozenset({
    ".cid",
    ".scd",
    ".icd",
    ".acd",
    ".l5x",
    ".cfg",
    ".xml",
    ".csv",
    ".json",
    ".txt",
})

_EXECUTABLE_MAGICS: tuple[tuple[bytes, str], ...] = (
    (b"MZ", "PE/COFF executable header (MZ) disguised inside OT payload"),
    (b"\x7fELF", "ELF binary executable header disguised inside OT payload"),
    (b"\xcf\xfa\xed\xfe", "Mach-O binary executable disguised inside OT payload"),
    (b"\xfe\xed\xfa\xcf", "Mach-O binary executable disguised inside OT payload"),
)


class AVScanConfig(BaseModel):
    """Runtime SFTP AV/CDR scanning configuration."""

    enabled: bool = True
    engine: Literal["builtin", "clamav", "icap"] = "builtin"
    endpoint_host: str = "127.0.0.1"
    endpoint_port: int = Field(default=3310, ge=1, le=65535)
    icap_service: str = "avscan"
    fail_closed: bool = True
    block_executables_in_ot: bool = True
    timeout_seconds: float = Field(default=5.0, ge=0.5, le=60.0)


class AVScanVerdict(BaseModel):
    """Structured outcome from SFTP AV/CDR payload inspection."""

    clean: bool
    verdict: Literal["clean", "infected", "blocked_cdr", "scanner_error"]
    engine: str
    filename: str
    sha256: str
    size_bytes: int
    signature: str = ""
    detail: str = ""


class SFTPAVScanner:
    """Scans staged SFTP uploads using built-in CDR, ClamAV INSTREAM, or ICAP RESPMOD."""

    def __init__(self, config: AVScanConfig | None = None) -> None:
        self.config = config or AVScanConfig()

    def update_config(self, config: AVScanConfig) -> AVScanConfig:
        """Replace active AV/CDR configuration."""
        self.config = config
        return self.config

    async def scan_bytes(self, filename: str, payload: bytes) -> AVScanVerdict:
        """Inspect staged bytes cleanly before forwarding into any OT asset."""
        sha = hashlib.sha256(payload).hexdigest()
        size = len(payload)
        if not self.config.enabled:
            return AVScanVerdict(
                clean=True,
                verdict="clean",
                engine="disabled",
                filename=filename,
                sha256=sha,
                size_bytes=size,
                detail="AV/CDR scanning disabled",
            )

        # Always run fast deterministic EICAR & disguised-binary CDR checks first.
        builtin_verdict = self._run_builtin_cdr(filename, payload, sha)
        if not builtin_verdict.clean:
            return builtin_verdict

        if self.config.engine == "clamav":
            return await self._scan_clamav(filename, payload, sha)
        if self.config.engine == "icap":
            return await self._scan_icap(filename, payload, sha)
        return builtin_verdict

    def _run_builtin_cdr(self, filename: str, payload: bytes, sha: str) -> AVScanVerdict:
        size = len(payload)
        if EICAR_TEST_SIGNATURE in payload:
            return AVScanVerdict(
                clean=False,
                verdict="infected",
                engine="builtin",
                filename=filename,
                sha256=sha,
                size_bytes=size,
                signature="EICAR-Test-Signature",
                detail="Blocked EICAR test malware signature in SFTP transfer.",
            )

        ext = posixpath.splitext(filename.lower())[1]
        if self.config.block_executables_in_ot and ext in _OT_DATA_EXTENSIONS:
            for magic, msg in _EXECUTABLE_MAGICS:
                if payload.startswith(magic):
                    return AVScanVerdict(
                        clean=False,
                        verdict="blocked_cdr",
                        engine="builtin",
                        filename=filename,
                        sha256=sha,
                        size_bytes=size,
                        signature="CDR-Disguised-Binary",
                        detail=f"{msg} ({filename})",
                    )

        return AVScanVerdict(
            clean=True,
            verdict="clean",
            engine="builtin",
            filename=filename,
            sha256=sha,
            size_bytes=size,
            detail="Clean under Airlock CDR + signature rules.",
        )

    async def _scan_clamav(self, filename: str, payload: bytes, sha: str) -> AVScanVerdict:
        size = len(payload)
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(self.config.endpoint_host, self.config.endpoint_port),
                timeout=self.config.timeout_seconds,
            )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-sftp-av] ClamAV connect failed: {exc}")
            if self.config.fail_closed:
                return AVScanVerdict(
                    clean=False,
                    verdict="scanner_error",
                    engine="clamav",
                    filename=filename,
                    sha256=sha,
                    size_bytes=size,
                    detail=f"ClamAV unreachable (fail-closed): {exc}",
                )
            return AVScanVerdict(
                clean=True,
                verdict="clean",
                engine="clamav",
                filename=filename,
                sha256=sha,
                size_bytes=size,
                detail="ClamAV unreachable (fail-open override)",
            )

        try:
            writer.write(b"zINSTREAM\x00")
            offset = 0
            chunk_sz = 65536
            while offset < size:
                chunk = payload[offset : offset + chunk_sz]
                writer.write(struct.pack("!I", len(chunk)) + chunk)
                offset += len(chunk)
            writer.write(struct.pack("!I", 0))
            await writer.drain()
            raw = await asyncio.wait_for(reader.read(4096), timeout=self.config.timeout_seconds)
            reply = raw.rstrip(b"\x00\r\n").decode("utf-8", errors="replace").strip()
            if "FOUND" in reply:
                sig = reply.replace("stream:", "").replace("FOUND", "").strip()
                return AVScanVerdict(
                    clean=False,
                    verdict="infected",
                    engine="clamav",
                    filename=filename,
                    sha256=sha,
                    size_bytes=size,
                    signature=sig or "ClamAV-Detection",
                    detail=f"ClamAV flagged upload: {reply}",
                )
            return AVScanVerdict(
                clean=True,
                verdict="clean",
                engine="clamav",
                filename=filename,
                sha256=sha,
                size_bytes=size,
                detail=reply or "stream: OK",
            )
        finally:
            writer.close()
            with contextlib.suppress(Exception):
                await writer.wait_closed()

    async def _scan_icap(self, filename: str, payload: bytes, sha: str) -> AVScanVerdict:
        size = len(payload)
        try:
            reader, writer = await asyncio.wait_for(
                asyncio.open_connection(self.config.endpoint_host, self.config.endpoint_port),
                timeout=self.config.timeout_seconds,
            )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-sftp-av] ICAP connect failed: {exc}")
            if self.config.fail_closed:
                return AVScanVerdict(
                    clean=False,
                    verdict="scanner_error",
                    engine="icap",
                    filename=filename,
                    sha256=sha,
                    size_bytes=size,
                    detail=f"ICAP server unreachable (fail-closed): {exc}",
                )
            return AVScanVerdict(
                clean=True,
                verdict="clean",
                engine="icap",
                filename=filename,
                sha256=sha,
                size_bytes=size,
                detail="ICAP server unreachable (fail-open override)",
            )

        try:
            http_hdr = (
                f"HTTP/1.1 200 OK\r\n"
                f"Content-Disposition: attachment; filename=\"{filename}\"\r\n"
                f"Content-Length: {size}\r\n\r\n"
            ).encode()
            res_body_offset = len(http_hdr)
            service = self.config.icap_service.strip("/") or "avscan"
            icap_hdr = (
                f"RESPMOD icap://{self.config.endpoint_host}:{self.config.endpoint_port}/{service} "
                "ICAP/1.0\r\n"
                f"Host: {self.config.endpoint_host}\r\n"
                "Allow: 204\r\n"
                f"Encapsulated: res-hdr=0, res-body={res_body_offset}\r\n\r\n"
            ).encode()
            chunk_hex = f"{size:x}\r\n".encode("ascii")
            writer.write(icap_hdr + http_hdr + chunk_hex + payload + b"\r\n0\r\n\r\n")
            await writer.drain()
            raw = await asyncio.wait_for(reader.read(8192), timeout=self.config.timeout_seconds)
            resp_text = raw.decode("utf-8", errors="replace")
            first_line = resp_text.splitlines()[0] if resp_text else ""
            if " 204 " in first_line or (
                "X-Infection-Found" not in resp_text and "X-Violations-Found" not in resp_text
            ):
                return AVScanVerdict(
                    clean=True,
                    verdict="clean",
                    engine="icap",
                    filename=filename,
                    sha256=sha,
                    size_bytes=size,
                    detail=first_line or "ICAP/1.0 204 No Modifications",
                )
            sig = "ICAP-Threat-Detected"
            for line in resp_text.splitlines():
                if line.lower().startswith(("x-infection-found:", "x-violations-found:")):
                    sig = line.split(":", 1)[1].strip()
                    break
            return AVScanVerdict(
                clean=False,
                verdict="infected",
                engine="icap",
                filename=filename,
                sha256=sha,
                size_bytes=size,
                signature=sig,
                detail=f"ICAP blocked SFTP artifact: {sig}",
            )
        finally:
            writer.close()
            with contextlib.suppress(Exception):
                await writer.wait_closed()
