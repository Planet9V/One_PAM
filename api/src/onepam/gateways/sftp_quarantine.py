"""Live wire SFTP inspection, policy enforcement, and SHA-256 quarantine server."""

from __future__ import annotations

import contextlib
import hashlib
import posixpath
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

import asyncssh

from onepam.core.logging import get_logger

_logger = get_logger(__name__)

DEFAULT_BLOCKED_EXTENSIONS: tuple[str, ...] = (
    ".exe",
    ".dll",
    ".ps1",
    ".bat",
    ".cmd",
    ".vbs",
    ".msi",
)


def sha256_file_digest(data: bytes) -> str:
    """Compute SHA-256 hex digest for SFTP relay CID/SCD/setting artifact quarantine."""
    return hashlib.sha256(data).hexdigest()


@dataclass(frozen=True, slots=True)
class SFTPPolicy:
    """Policy rules enforced on inbound/outbound SFTP transfers."""

    allow_upload: bool = True
    allow_download: bool = True
    max_upload_bytes: int = 25 * 1024 * 1024
    blocked_extensions: tuple[str, ...] = DEFAULT_BLOCKED_EXTENSIONS


@dataclass
class _StagedSFTPHandle:
    """In-memory staged SFTP file buffer hashed and policy-checked on close."""

    filename: str
    is_write: bool
    buffer: bytearray
    max_bytes: int
    upstream_file: Any = None
    offset_cursor: int = 0


class AirlockSFTPQuarantineServer(asyncssh.SFTPServer):
    """SFTP server intercepting wire transfers for policy enforcement and SHA-256 quarantine."""

    def __init__(
        self,
        chan: asyncssh.SSHServerChannel[Any],
        *,
        policy: SFTPPolicy | None = None,
        session_id: str = "sftp-session",
        operator: str = "operator",
        upstream_sftp: asyncssh.SFTPClient | None = None,
        storage_service: Any = None,
        av_scanner: Any = None,
        on_transfer: Callable[[str, str, int], Awaitable[None]] | None = None,
        on_block: Callable[[str, str], Awaitable[None]] | None = None,
        on_close: Callable[[], Awaitable[None]] | None = None,
    ) -> None:
        super().__init__(chan)
        self.policy = policy or SFTPPolicy()
        self.session_id = session_id
        self.operator = operator
        self._upstream_sftp = upstream_sftp
        self._storage_service = storage_service
        self._av_scanner = av_scanner
        self._on_transfer = on_transfer
        self._on_block = on_block
        self._on_close = on_close

    async def exit(self) -> None:
        """Close upstream SFTP client and proxy connection when SFTP channel exits."""
        if self._upstream_sftp is not None:
            with contextlib.suppress(Exception):
                self._upstream_sftp.exit()
            self._upstream_sftp = None
        if self._on_close is not None:
            with contextlib.suppress(Exception):
                await self._on_close()

    async def quarantine_bytes(self, filename: str, payload: bytes) -> str:
        """Compute SHA-256 digest for staged file, persist if enabled, and notify audit callback."""
        digest = sha256_file_digest(payload)
        if self._storage_service is not None:
            safe_name = posixpath.basename(filename).replace("..", "_") or "artifact.bin"
            await self._storage_service.put_bytes_async(
                object_key=f"quarantine/{self.session_id}/{digest[:12]}_{safe_name}",
                data=payload,
                content_type="application/octet-stream",
            )
        if self._on_transfer is not None:
            await self._on_transfer(filename, digest, len(payload))
        return digest

    @staticmethod
    def _decode_path(path: bytes | str) -> str:
        return path.decode("utf-8", errors="replace") if isinstance(path, bytes) else path

    def _is_extension_blocked(self, filename: str) -> bool:
        lower = posixpath.basename(filename).lower()
        return any(lower.endswith(ext.lower()) for ext in self.policy.blocked_extensions)

    async def open(
        self,
        path: bytes,
        pflags: int,
        attrs: asyncssh.SFTPAttrs,
    ) -> _StagedSFTPHandle:
        """Validate upload/download ACLs and blocked file extensions on open."""
        _ = attrs
        filename = self._decode_path(path)
        is_write = bool(pflags & (asyncssh.FXF_WRITE | asyncssh.FXF_CREAT | asyncssh.FXF_TRUNC))

        if is_write:
            if not self.policy.allow_upload:
                if self._on_block is not None:
                    await self._on_block(filename, "SFTP upload denied by FileTransferACL")
                raise asyncssh.SFTPPermissionDenied("SFTP upload denied by FileTransferACL")
            if self._is_extension_blocked(filename):
                reason = f"Blocked file extension in quarantine policy: {filename}"
                if self._on_block is not None:
                    await self._on_block(filename, reason)
                raise asyncssh.SFTPPermissionDenied(reason)
            return _StagedSFTPHandle(
                filename=filename,
                is_write=True,
                buffer=bytearray(),
                max_bytes=self.policy.max_upload_bytes,
            )

        if not self.policy.allow_download:
            if self._on_block is not None:
                await self._on_block(filename, "SFTP download denied by FileTransferACL")
            raise asyncssh.SFTPPermissionDenied("SFTP download denied by FileTransferACL")
        if self._is_extension_blocked(filename):
            reason = f"Blocked file extension in download policy: {filename}"
            if self._on_block is not None:
                await self._on_block(filename, reason)
            raise asyncssh.SFTPPermissionDenied(reason)

        if self._upstream_sftp is not None:
            upstream_file = await self._upstream_sftp.open(filename, "rb")
            if hasattr(upstream_file, "stat"):
                try:
                    up_attrs = await upstream_file.stat()
                    if (
                        up_attrs is not None
                        and up_attrs.size is not None
                        and up_attrs.size > self.policy.max_upload_bytes
                    ):
                        await upstream_file.close()
                        if self._on_block is not None:
                            await self._on_block(
                                filename,
                                "SFTP download exceeded limit "
                                f"({self.policy.max_upload_bytes} bytes)",
                            )
                        raise asyncssh.SFTPPermissionDenied(
                            "SFTP download exceeds FileTransferACL size ceiling"
                        )
                except asyncssh.SFTPPermissionDenied:
                    raise
                except Exception:  # noqa: BLE001
                    pass
            return _StagedSFTPHandle(
                filename=filename,
                is_write=False,
                buffer=bytearray(),
                max_bytes=self.policy.max_upload_bytes,
                upstream_file=upstream_file,
            )
        raise asyncssh.SFTPNoSuchFile(f"No upstream file available for {filename}")

    async def read(self, file_obj: _StagedSFTPHandle, offset: int, size: int) -> bytes:
        """Read bytes from proxied upstream SFTP file within policy byte limit."""
        if file_obj.max_bytes >= 0 and offset > file_obj.max_bytes:
            if self._on_block is not None:
                await self._on_block(
                    file_obj.filename,
                    f"SFTP download exceeded limit ({file_obj.max_bytes} bytes)",
                )
            raise asyncssh.SFTPPermissionDenied("SFTP download exceeds policy byte ceiling")
        if file_obj.upstream_file is not None:
            await file_obj.upstream_file.seek(offset)
            data = await file_obj.upstream_file.read(size)
            raw = data.encode("utf-8") if isinstance(data, str) else bytes(data)
            if file_obj.max_bytes >= 0 and offset + len(raw) > file_obj.max_bytes:
                if self._on_block is not None:
                    await self._on_block(
                        file_obj.filename,
                        f"SFTP download exceeded limit ({file_obj.max_bytes} bytes)",
                    )
                raise asyncssh.SFTPPermissionDenied("SFTP download exceeds policy byte ceiling")
            return raw
        return b""

    async def write(self, file_obj: _StagedSFTPHandle, offset: int, data: bytes) -> int:
        """Stage uploaded SFTP bytes cleanly within max_upload_bytes ceiling."""
        end_pos = offset + len(data)
        if end_pos > file_obj.max_bytes:
            if self._on_block is not None:
                await self._on_block(
                    file_obj.filename,
                    f"SFTP upload exceeded limit ({file_obj.max_bytes} bytes)",
                )
            raise asyncssh.SFTPPermissionDenied("SFTP upload exceeds policy byte ceiling")
        if end_pos > len(file_obj.buffer):
            file_obj.buffer.extend(b"\x00" * (end_pos - len(file_obj.buffer)))
        file_obj.buffer[offset:end_pos] = data
        return len(data)

    async def close(self, file_obj: _StagedSFTPHandle) -> None:
        """Scan, hash staged upload into quarantine ledger, and forward upstream if clean."""
        if file_obj.is_write:
            payload = bytes(file_obj.buffer)
            if self._av_scanner is not None:
                verdict = await self._av_scanner.scan_bytes(file_obj.filename, payload)
                if not verdict.clean:
                    await self.quarantine_bytes(file_obj.filename, payload)
                    reason = f"AV/CDR blocked SFTP upload ({verdict.verdict}): {verdict.detail}"
                    if self._on_block is not None:
                        await self._on_block(file_obj.filename, reason)
                    raise asyncssh.SFTPPermissionDenied(reason)
            await self.quarantine_bytes(file_obj.filename, payload)
            if self._upstream_sftp is not None:
                try:
                    async with self._upstream_sftp.open(file_obj.filename, "wb") as up_fh:
                        await up_fh.write(payload)
                except asyncssh.SFTPPermissionDenied:
                    if posixpath.dirname(file_obj.filename) != "/":
                        raise
                    rel_name = posixpath.basename(file_obj.filename)
                    if rel_name:
                        try:
                            async with self._upstream_sftp.open(rel_name, "wb") as rel_fh:
                                await rel_fh.write(payload)
                        except Exception as exc:  # noqa: BLE001
                            _logger.warning(f"[onepam-sftp] Quarantined '{file_obj.filename}'; "
                                f"upstream home write skipped: {exc}")
        elif file_obj.upstream_file is not None:
            await file_obj.upstream_file.close()

    async def stat(self, path: bytes) -> asyncssh.SFTPAttrs:
        """Forward stat or return synthetic directory attrs when no local chroot is used."""
        filename = self._decode_path(path)
        if self._upstream_sftp is not None:
            return await self._upstream_sftp.stat(filename)
        if filename in {".", "/", ""}:
            return asyncssh.SFTPAttrs(permissions=0o40755, size=0)
        raise asyncssh.SFTPNoSuchFile(filename)

    async def lstat(self, path: bytes) -> asyncssh.SFTPAttrs:
        """Delegate lstat cleanly."""
        return await self.stat(path)

    async def fstat(self, file_obj: _StagedSFTPHandle) -> asyncssh.SFTPAttrs:
        """Return size metadata for active staged or proxied file handle."""
        if file_obj.upstream_file is not None and hasattr(file_obj.upstream_file, "stat"):
            return await file_obj.upstream_file.stat()
        return asyncssh.SFTPAttrs(size=len(file_obj.buffer), permissions=0o100644)

    async def scandir(self, path: bytes) -> list[asyncssh.SFTPName]:
        """Forward directory listing to upstream SFTP when attached."""
        filename = self._decode_path(path)
        if self._upstream_sftp is not None:
            return await self._upstream_sftp.readdir(filename)
        return []

    async def realpath(self, path: bytes) -> bytes:
        """Normalize remote path cleanly without exposing host local filesystem."""
        decoded = self._decode_path(path) or "/"
        norm = posixpath.normpath(decoded if decoded.startswith("/") else f"/{decoded}")
        return norm.encode("utf-8")
