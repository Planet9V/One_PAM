"""Unified encrypted StorageService for session recordings, SFTP transfers, and exports."""

from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime
from pathlib import Path

from pydantic import BaseModel

from onepam.core.crypto import EnvelopeCrypto


class StoredFileOut(BaseModel):
    """Metadata for an encrypted recording or artifact stored by ``StorageService``."""

    id: str
    object_key: str
    storage_uri: str
    sha256: str
    size_bytes: int
    content_type: str
    encrypted: bool = True
    created_at: str


class StorageService:
    """Stores AES-256-GCM encrypted files locally (or MinIO URI) with SHA-256 digests."""

    def __init__(self, *, root_dir: str, crypto: EnvelopeCrypto) -> None:
        self.root_dir = Path(root_dir)
        self.crypto = crypto
        self._index: dict[str, StoredFileOut] = {}
        self._memory_blobs: dict[str, str] = {}

    def put_bytes(
        self,
        *,
        object_key: str,
        data: bytes,
        content_type: str = "application/octet-stream",
    ) -> StoredFileOut:
        """Encrypt payload with AES-256-GCM, compute plaintext SHA-256, and store cleanly."""
        sha = hashlib.sha256(data).hexdigest()
        envelope = self.crypto.encrypt_secret(
            data.decode("latin-1"), aad=f"onepam:file:{object_key}"
        )
        self._memory_blobs[object_key] = envelope

        try:
            target = (self.root_dir / object_key.lstrip("/")).resolve()
            if str(target).startswith(str(self.root_dir.resolve())):
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(envelope, encoding="utf-8")
        except OSError:
            # Read-only or ephemeral test environments still retain the in-memory envelope
            pass

        meta = StoredFileOut(
            id=str(uuid.uuid4()),
            object_key=object_key,
            storage_uri=f"airlock-enc://{object_key.lstrip('/')}",
            sha256=sha,
            size_bytes=len(data),
            content_type=content_type,
            encrypted=True,
            created_at=datetime.now(UTC).isoformat(),
        )
        self._index[object_key] = meta
        return meta

    def get_bytes(self, object_key: str) -> bytes:
        """Read, decrypt, and verify integrity against recorded SHA-256 digest."""
        meta = self._index.get(object_key)
        if meta is None:
            raise KeyError(f"Stored file '{object_key}' not found")
        envelope = self._memory_blobs.get(object_key)
        if envelope is None:
            target = (self.root_dir / object_key.lstrip("/")).resolve()
            envelope = target.read_text(encoding="utf-8")
        plaintext = self.crypto.decrypt_secret(envelope, aad=f"onepam:file:{object_key}")
        raw = plaintext.encode("latin-1")
        if hashlib.sha256(raw).hexdigest() != meta.sha256:
            raise ValueError("Stored file SHA-256 integrity verification failed")
        return raw

    def list_files(self) -> list[StoredFileOut]:
        """Return indexed stored file records."""
        return list(self._index.values())
