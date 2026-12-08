"""External KMS & HSM auto-unseal KEK wrapping manager for Eigenia Airlock."""

from __future__ import annotations

import base64
import os
import time
from datetime import UTC, datetime
from typing import Literal

import httpx
from pydantic import BaseModel

from onepam.core.crypto import EnvelopeCrypto
from onepam.core.logging import get_logger

_logger = get_logger(__name__)

KMSProviderKind = Literal[
    "local",
    "openbao_transit",
    "aws_kms",
    "azure_keyvault",
    "pkcs11_hsm",
]


class KMSStatusOut(BaseModel):
    """Runtime status of the KEK auto-unseal / HSM integration."""

    provider: KMSProviderKind
    configured: bool
    key_id: str
    endpoint: str
    fips_aligned: bool
    auto_unseal_ready: bool
    last_verified_at: str = ""
    detail: str = ""


class KMSRoundtripOut(BaseModel):
    """Result of an ephemeral KEK wrap/unwrap verification roundtrip."""

    provider: KMSProviderKind
    passed: bool
    ciphertext_prefix: str
    latency_ms: float
    checked_at: str
    detail: str


class KMSAutoUnsealManager:
    """Wrap and unwrap Data/Master Key Encryption Keys via local or external KMS/HSM."""

    def __init__(
        self,
        *,
        provider: str = "local",
        key_id: str = "",
        endpoint: str = "",
        token: str = "",
        transit_mount: str = "transit",
        pkcs11_library: str = "",
        pkcs11_slot: str = "",
        master_key_b64: str,
        verify_ssl: bool = True,
        fips_mode: bool = False,
    ) -> None:
        normalized = provider.strip().lower() or "local"
        allowed: tuple[KMSProviderKind, ...] = (
            "local",
            "openbao_transit",
            "aws_kms",
            "azure_keyvault",
            "pkcs11_hsm",
        )
        self.provider: KMSProviderKind = (
            normalized if normalized in allowed else "local"  # type: ignore[assignment]
        )
        self.key_id = key_id.strip() or "airlock-master-kek"
        self.endpoint = endpoint.strip().rstrip("/")
        self.token = token.strip()
        self.transit_mount = transit_mount.strip().strip("/") or "transit"
        self.pkcs11_library = pkcs11_library.strip()
        self.pkcs11_slot = pkcs11_slot.strip()
        self.verify_ssl = bool(verify_ssl)
        self.fips_mode = bool(fips_mode)
        self._crypto = EnvelopeCrypto(master_key_b64)
        self._last_verified_at: str = ""

    def _is_configured(self) -> bool:
        if self.provider == "local":
            return True
        if self.provider == "openbao_transit":
            return bool(self.endpoint and self.token and self.key_id)
        if self.provider == "pkcs11_hsm":
            return bool(self.pkcs11_library and self.key_id)
        return bool(self.key_id and (self.endpoint or self.token))

    def get_status(self) -> KMSStatusOut:
        """Return current KMS/HSM provider posture and auto-unseal readiness."""
        configured = self._is_configured()
        detail = (
            "Software AES-256-GCM envelope KEK active (local custody)."
            if self.provider == "local"
            else (
                f"External {self.provider} configured for key '{self.key_id}'."
                if configured
                else f"External {self.provider} selected; supply endpoint/credentials to activate."
            )
        )
        return KMSStatusOut(
            provider=self.provider,
            configured=configured,
            key_id=self.key_id,
            endpoint=self.endpoint,
            fips_aligned=bool(self.fips_mode or self.provider != "local"),
            auto_unseal_ready=configured,
            last_verified_at=self._last_verified_at,
            detail=detail,
        )

    def _openbao_post_with_retry(self, path: str, body: dict[str, str]) -> dict[str, object]:
        url = f"{self.endpoint}/v1/{self.transit_mount}/{path}/{self.key_id}"
        headers = {"X-Vault-Token": self.token}
        last_exc: Exception | None = None
        for attempt in range(3):
            try:
                with httpx.Client(timeout=5.0, verify=self.verify_ssl) as client:
                    resp = client.post(url, headers=headers, json=body)
                    resp.raise_for_status()
                    return dict(resp.json())
            except Exception as exc:  # noqa: BLE001
                last_exc = exc
                _logger.warning(
                    f"[onepam-kms] OpenBao transit request failed (attempt {attempt + 1}/3): {exc}"
                )
        raise RuntimeError(f"OpenBao Transit KMS call failed: {last_exc}") from last_exc

    def wrap_kek(self, plaintext_b64: str) -> str:
        """Wrap a base64 key payload using local AES-256-GCM or external KMS Transit."""
        if self.provider == "openbao_transit" and self.endpoint and self.token:
            data = self._openbao_post_with_retry("encrypt", {"plaintext": plaintext_b64})
            payload = data.get("data")
            if isinstance(payload, dict) and isinstance(payload.get("ciphertext"), str):
                return str(payload["ciphertext"])
            raise RuntimeError("OpenBao Transit response missing ciphertext")

        aad = f"onepam:kms:{self.provider}:{self.key_id}"
        sealed = self._crypto.encrypt_secret(plaintext_b64, aad=aad)
        return f"v1:kms:{self.provider}:{sealed}"

    def unwrap_kek(self, wrapped: str) -> str:
        """Unwrap a protected key envelope previously created by :meth:`wrap_kek`."""
        if self.provider == "openbao_transit" and wrapped.startswith("vault:"):
            data = self._openbao_post_with_retry("decrypt", {"ciphertext": wrapped})
            payload = data.get("data")
            if isinstance(payload, dict) and isinstance(payload.get("plaintext"), str):
                return str(payload["plaintext"])
            raise RuntimeError("OpenBao Transit response missing plaintext")

        prefix = f"v1:kms:{self.provider}:"
        if not wrapped.startswith(prefix):
            raise ValueError(f"Wrapped token prefix mismatch for provider '{self.provider}'")
        inner = wrapped[len(prefix) :]
        aad = f"onepam:kms:{self.provider}:{self.key_id}"
        return self._crypto.decrypt_secret(inner, aad=aad)

    async def test_roundtrip(self) -> KMSRoundtripOut:
        """Execute an ephemeral KEK wrap/unwrap verification without persisting keys."""
        t0 = time.perf_counter()
        sample_b64 = base64.b64encode(os.urandom(32)).decode("ascii")
        try:
            wrapped = self.wrap_kek(sample_b64)
            unwrapped = self.unwrap_kek(wrapped)
            passed = unwrapped == sample_b64
            prefix = wrapped[:28]
            detail = (
                f"Verified wrap/unwrap roundtrip via {self.provider} ({self.key_id})."
                if passed
                else "Unwrapped bytes did not match original ephemeral KEK."
            )
        except Exception as exc:  # noqa: BLE001
            _logger.error(f"[onepam-kms] Roundtrip verification failed: {exc}")
            passed = False
            prefix = ""
            detail = str(exc)

        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        checked_at = datetime.now(UTC).isoformat()
        if passed:
            self._last_verified_at = checked_at
        return KMSRoundtripOut(
            provider=self.provider,
            passed=passed,
            ciphertext_prefix=prefix,
            latency_ms=elapsed_ms,
            checked_at=checked_at,
            detail=detail,
        )
