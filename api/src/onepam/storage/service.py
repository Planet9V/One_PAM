"""Unified encrypted StorageService for session recordings, SFTP transfers, and MinIO S3."""

from __future__ import annotations

import base64
import hashlib
import hmac
import sys
import uuid
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlparse

import httpx
from pydantic import BaseModel

from onepam.core.crypto import EnvelopeCrypto
from onepam.core.retry import async_retry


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


def _hmac_sha256(key: bytes, msg: str) -> bytes:
    """Compute HMAC-SHA256 digest."""
    return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()


class MinIOS3Client:
    """Lightweight AWS Signature Version 4 client for MinIO S3 over ``httpx``."""

    def __init__(
        self,
        *,
        endpoint: str,
        access_key: str,
        secret_key: str,
        bucket: str = "airlock-replays",
        region: str = "eu-central-1",
    ) -> None:
        self.endpoint = endpoint.rstrip("/")
        self.access_key = access_key
        self.secret_key = secret_key
        self.bucket = bucket
        self.region = region

    def sign_v4_headers(
        self,
        *,
        method: str,
        path: str,
        payload: bytes = b"",
        content_type: str | None = None,
        now: datetime | None = None,
    ) -> dict[str, str]:
        """Compute AWS Signature Version 4 headers for an S3 HTTP request."""
        ts = now or datetime.now(UTC)
        amz_date = ts.strftime("%Y%m%dT%H%M%SZ")
        date_stamp = ts.strftime("%Y%m%d")
        parsed = urlparse(self.endpoint)
        host = parsed.netloc
        payload_hash = hashlib.sha256(payload).hexdigest()

        canonical_uri = quote(path, safe="/-_.~")
        headers_map: dict[str, str] = {
            "host": host,
            "x-amz-content-sha256": payload_hash,
            "x-amz-date": amz_date,
        }
        if content_type:
            headers_map["content-type"] = content_type

        sorted_keys = sorted(headers_map)
        canonical_headers = "".join(f"{k}:{headers_map[k]}\n" for k in sorted_keys)
        signed_headers = ";".join(sorted_keys)
        canonical_request = "\n".join(
            [
                method.upper(),
                canonical_uri,
                "",
                canonical_headers,
                signed_headers,
                payload_hash,
            ]
        )

        credential_scope = f"{date_stamp}/{self.region}/s3/aws4_request"
        string_to_sign = "\n".join(
            [
                "AWS4-HMAC-SHA256",
                amz_date,
                credential_scope,
                hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
            ]
        )

        k_date = _hmac_sha256(f"AWS4{self.secret_key}".encode(), date_stamp)
        k_region = _hmac_sha256(k_date, self.region)
        k_service = _hmac_sha256(k_region, "s3")
        k_signing = _hmac_sha256(k_service, "aws4_request")
        signature = hmac.new(
            k_signing, string_to_sign.encode("utf-8"), hashlib.sha256
        ).hexdigest()

        auth_header = (
            f"AWS4-HMAC-SHA256 Credential={self.access_key}/{credential_scope}, "
            f"SignedHeaders={signed_headers}, Signature={signature}"
        )
        out = {
            "Authorization": auth_header,
            "x-amz-date": amz_date,
            "x-amz-content-sha256": payload_hash,
        }
        if content_type:
            out["Content-Type"] = content_type
        return out

    async def put_object(
        self,
        object_key: str,
        payload: bytes,
        content_type: str = "application/octet-stream",
    ) -> str:
        """Upload an encrypted object to MinIO via SigV4 PUT with 3x retry."""
        key = object_key.lstrip("/")
        path = f"/{self.bucket}/{key}"
        url = f"{self.endpoint}{path}"

        async def _send() -> str:
            headers = self.sign_v4_headers(
                method="PUT", path=path, payload=payload, content_type=content_type
            )
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.put(url, content=payload, headers=headers)
                resp.raise_for_status()
            return f"s3://{self.bucket}/{key}"

        try:
            return await async_retry(
                _send, max_attempts=3, base_delay=0.25, operation_name="minio_put"
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-storage] MinIO PUT failed for '{key}': {exc}", file=sys.stderr)
            raise

    async def get_object(self, object_key: str) -> bytes:
        """Fetch an encrypted object from MinIO via SigV4 GET with 3x retry."""
        key = object_key.lstrip("/")
        path = f"/{self.bucket}/{key}"
        url = f"{self.endpoint}{path}"

        async def _send_get() -> bytes:
            headers = self.sign_v4_headers(method="GET", path=path, payload=b"")
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(url, headers=headers)
                resp.raise_for_status()
                return resp.content

        try:
            return await async_retry(
                _send_get, max_attempts=3, base_delay=0.25, operation_name="minio_get"
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[onepam-storage] MinIO GET failed for '{key}': {exc}", file=sys.stderr)
            raise


class StorageService:
    """Stores AES-256-GCM encrypted files locally, in PostgreSQL, and in MinIO S3."""

    _MAX_MEMORY_CACHE_ITEMS = 8
    _MAX_MEMORY_CACHE_BYTES = 262_144

    def __init__(
        self,
        *,
        root_dir: str,
        crypto: EnvelopeCrypto,
        minio_client: MinIOS3Client | None = None,
    ) -> None:
        self.root_dir = Path(root_dir)
        self.crypto = crypto
        self.minio_client = minio_client
        self._pool: Any | None = None
        self._index: dict[str, StoredFileOut] = {}
        self._memory_blobs: dict[str, str] = {}

    def attach_pool(self, pool: Any | None) -> None:
        """Attach an asyncpg pool for durable ``stored_files`` persistence."""
        self._pool = pool

    def _safe_local_path(self, object_key: str) -> Path:
        """Resolve an object key inside ``root_dir`` and raise on path traversal."""
        root_resolved = self.root_dir.resolve()
        target = (root_resolved / object_key.lstrip("/")).resolve()
        if not target.is_relative_to(root_resolved):
            raise ValueError(f"Unsafe storage object_key path traversal: '{object_key}'")
        return target

    def _cache_memory_blob(
        self,
        object_key: str,
        envelope: str,
        *,
        has_persistent_backend: bool,
    ) -> None:
        """Cache encrypted envelope in memory only when unboundedly needed or within LRU bounds."""
        if not has_persistent_backend:
            self._memory_blobs[object_key] = envelope
            return
        if len(envelope.encode("utf-8")) > self._MAX_MEMORY_CACHE_BYTES:
            self._memory_blobs.pop(object_key, None)
            return
        self._memory_blobs.pop(object_key, None)
        self._memory_blobs[object_key] = envelope
        while len(self._memory_blobs) > self._MAX_MEMORY_CACHE_ITEMS:
            oldest_key = next(iter(self._memory_blobs))
            self._memory_blobs.pop(oldest_key, None)

    def _decrypt_and_verify(self, object_key: str, meta: StoredFileOut, envelope: str) -> bytes:
        """Decrypt an AES-256-GCM envelope and verify SHA-256 against stored metadata."""
        plaintext = self.crypto.decrypt_secret(envelope, aad=f"onepam:file:{object_key}")
        raw = plaintext.encode("latin-1")
        if hashlib.sha256(raw).hexdigest() != meta.sha256:
            raise ValueError("Stored file SHA-256 integrity verification failed")
        return raw

    async def ensure_schema_and_load(self) -> None:
        """Ensure ``stored_files`` columns exist and hydrate in-memory metadata index only."""
        if self._pool is None:
            return
        async with self._pool.acquire() as conn:
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS stored_files (
                    id UUID PRIMARY KEY,
                    object_key TEXT UNIQUE NOT NULL,
                    storage_uri TEXT NOT NULL DEFAULT '',
                    content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
                    size_bytes BIGINT NOT NULL DEFAULT 0,
                    sha256 TEXT NOT NULL,
                    encrypted BOOLEAN NOT NULL DEFAULT TRUE,
                    storage_backend TEXT NOT NULL DEFAULT 'local',
                    blob_b64 TEXT NOT NULL DEFAULT '',
                    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
                );
                """
            )
            await conn.execute(
                """
                ALTER TABLE stored_files
                    ADD COLUMN IF NOT EXISTS encrypted BOOLEAN NOT NULL DEFAULT TRUE,
                    ADD COLUMN IF NOT EXISTS storage_backend TEXT NOT NULL DEFAULT 'local',
                    ADD COLUMN IF NOT EXISTS blob_b64 TEXT NOT NULL DEFAULT '';
                """
            )
            rows = await conn.fetch(
                """
                SELECT id, object_key, storage_uri, content_type, size_bytes, sha256,
                       encrypted, storage_backend, created_at
                FROM stored_files
                ORDER BY created_at DESC
                """
            )
        for row in rows:
            row_map = dict(row)
            key = str(row_map["object_key"])
            backend = str(row_map.get("storage_backend") or "local")
            uri = str(row_map.get("storage_uri") or "") or (
                f"s3://{self.minio_client.bucket}/{key.lstrip('/')}"
                if backend == "minio" and self.minio_client
                else f"airlock-enc://{key.lstrip('/')}"
            )
            raw_ts = row_map["created_at"]
            created_iso = (
                raw_ts.isoformat()
                if isinstance(raw_ts, datetime)
                else datetime.fromtimestamp(int(raw_ts), tz=UTC).isoformat()
            )
            self._index[key] = StoredFileOut(
                id=str(row_map["id"]),
                object_key=key,
                storage_uri=uri,
                sha256=str(row_map["sha256"]),
                size_bytes=int(row_map["size_bytes"]),
                content_type=str(row_map["content_type"]),
                encrypted=bool(row_map["encrypted"]),
                created_at=created_iso,
            )

    def _put_encrypted(
        self,
        *,
        object_key: str,
        data: bytes,
        content_type: str,
    ) -> tuple[StoredFileOut, str]:
        """Encrypt payload, write to local encrypted disk root when writable, and index metadata."""
        sha = hashlib.sha256(data).hexdigest()
        envelope = self.crypto.encrypt_secret(
            data.decode("latin-1"), aad=f"onepam:file:{object_key}"
        )
        target = self._safe_local_path(object_key)
        wrote_disk = False
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(envelope, encoding="utf-8")
            wrote_disk = True
        except OSError:
            pass

        has_persistent_backend = (
            wrote_disk or self._pool is not None or self.minio_client is not None
        )
        self._cache_memory_blob(
            object_key,
            envelope,
            has_persistent_backend=has_persistent_backend,
        )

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
        return meta, envelope

    def put_bytes(
        self,
        *,
        object_key: str,
        data: bytes,
        content_type: str = "application/octet-stream",
    ) -> StoredFileOut:
        """Encrypt payload with AES-256-GCM, compute plaintext SHA-256, and store cleanly."""
        meta, _ = self._put_encrypted(
            object_key=object_key,
            data=data,
            content_type=content_type,
        )
        return meta

    async def put_bytes_async(
        self,
        *,
        object_key: str,
        data: bytes,
        content_type: str = "application/octet-stream",
    ) -> StoredFileOut:
        """Encrypt payload, upload to MinIO if configured, and persist metadata to PostgreSQL."""
        meta, envelope = self._put_encrypted(
            object_key=object_key,
            data=data,
            content_type=content_type,
        )
        backend = "local"

        if self.minio_client is not None:
            try:
                uri = await self.minio_client.put_object(
                    object_key,
                    envelope.encode("utf-8"),
                    content_type="application/json",
                )
                meta = meta.model_copy(update={"storage_uri": uri})
                self._index[object_key] = meta
                backend = "minio"
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[onepam-storage] MinIO upload skipped, keeping PG/local copy: {exc}",
                    file=sys.stderr,
                )

        if self._pool is not None:
            blob_b64 = base64.b64encode(envelope.encode("utf-8")).decode("ascii")
            created_dt = datetime.fromisoformat(meta.created_at)
            async with self._pool.acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO stored_files (
                        id, object_key, storage_uri, content_type, size_bytes, sha256,
                        encrypted, storage_backend, blob_b64, created_at
                    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                    ON CONFLICT (object_key) DO UPDATE SET
                        storage_uri = EXCLUDED.storage_uri,
                        content_type = EXCLUDED.content_type,
                        size_bytes = EXCLUDED.size_bytes,
                        sha256 = EXCLUDED.sha256,
                        encrypted = EXCLUDED.encrypted,
                        storage_backend = EXCLUDED.storage_backend,
                        blob_b64 = EXCLUDED.blob_b64,
                        created_at = EXCLUDED.created_at
                    """,
                    uuid.UUID(meta.id),
                    object_key,
                    meta.storage_uri,
                    meta.content_type,
                    meta.size_bytes,
                    meta.sha256,
                    meta.encrypted,
                    backend,
                    blob_b64,
                    created_dt,
                )
        return meta

    def get_bytes(self, object_key: str) -> bytes:
        """Read, decrypt, and verify integrity against recorded SHA-256 digest."""
        meta = self._index.get(object_key)
        if meta is None:
            raise KeyError(f"Stored file '{object_key}' not found")
        envelope = self._memory_blobs.get(object_key)
        if envelope is None:
            target = self._safe_local_path(object_key)
            if not target.exists():
                raise KeyError(f"Stored file payload '{object_key}' missing on disk")
            envelope = target.read_text(encoding="utf-8")
        return self._decrypt_and_verify(object_key, meta, envelope)

    async def get_bytes_async(self, object_key: str) -> bytes:
        """Fetch from memory, PG, disk, or MinIO S3 and decrypt with integrity check."""
        envelope = self._memory_blobs.get(object_key)
        if envelope is not None and object_key in self._index:
            return self._decrypt_and_verify(object_key, self._index[object_key], envelope)

        if self._pool is not None:
            async with self._pool.acquire() as conn:
                row = await conn.fetchrow(
                    """
                    SELECT id, object_key, storage_uri, content_type, size_bytes, sha256,
                           encrypted, storage_backend, blob_b64, created_at
                    FROM stored_files WHERE object_key = $1
                    """,
                    object_key,
                )
            if row is not None:
                row_map = dict(row)
                raw_ts = row_map["created_at"]
                created_iso = (
                    raw_ts.isoformat()
                    if isinstance(raw_ts, datetime)
                    else datetime.fromtimestamp(int(raw_ts), tz=UTC).isoformat()
                )
                self._index[object_key] = StoredFileOut(
                    id=str(row_map["id"]),
                    object_key=object_key,
                    storage_uri=str(row_map.get("storage_uri") or "")
                    or f"airlock-enc://{object_key.lstrip('/')}",
                    sha256=str(row_map["sha256"]),
                    size_bytes=int(row_map["size_bytes"]),
                    content_type=str(row_map["content_type"]),
                    encrypted=bool(row_map["encrypted"]),
                    created_at=created_iso,
                )
                blob_b64 = str(row_map.get("blob_b64") or "")
                if blob_b64:
                    envelope = base64.b64decode(blob_b64.encode("ascii")).decode("utf-8")

        if envelope is None and self.minio_client is not None:
            try:
                raw_env = await self.minio_client.get_object(object_key)
                envelope = raw_env.decode("utf-8")
            except Exception as exc:  # noqa: BLE001
                print(
                    f"[onepam-storage] MinIO fallback fetch failed for '{object_key}': {exc}",
                    file=sys.stderr,
                )

        if envelope is not None:
            meta = self._index.get(object_key)
            if meta is None:
                raise KeyError(f"Stored file '{object_key}' not found")
            return self._decrypt_and_verify(object_key, meta, envelope)

        return self.get_bytes(object_key)

    def list_files(self) -> list[StoredFileOut]:
        """Return indexed stored file records."""
        return list(self._index.values())
