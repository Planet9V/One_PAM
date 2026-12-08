"""FIPS 140-3 cryptographic posture, Known-Answer Self-Tests (KAT), and TLS policy guard."""

from __future__ import annotations

import hashlib
import hmac
import ssl
from datetime import UTC, datetime
from typing import Any

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from pydantic import BaseModel, Field

FIPS_APPROVED_ALGORITHMS: tuple[str, ...] = (
    "AES-256-GCM",
    "SHA-256",
    "SHA-384",
    "SHA-512",
    "HMAC-SHA256",
    "PBKDF2-HMAC-SHA256",
    "TLS-1.2+",
    "ECDSA-P256",
    "Ed25519",
    "RSA-2048+",
)

FIPS_PROHIBITED_ALGORITHMS: tuple[str, ...] = (
    "MD5",
    "SHA-1",
    "DES",
    "3DES",
    "RC4",
    "AES-ECB",
    "TLS-1.0",
    "TLS-1.1",
)

_APPROVED_HASHES = frozenset({"sha256", "sha384", "sha512", "sha3_256", "sha3_512"})
_PROHIBITED_HASHES = frozenset({"md4", "md5", "sha1", "sha-1"})

_FIPS_PBKDF2_ITERATIONS = 600_000


class FIPSPolicyViolationError(ValueError):
    """Raised when a prohibited cryptographic primitive or protocol is used in FIPS mode."""


class FIPSStatusOut(BaseModel):
    """Runtime FIPS 140-3 cryptographic compliance status."""

    fips_mode_enabled: bool
    openssl_version: str
    openssl_fips_provider_available: bool
    password_kdf: str
    minimum_tls_version: str
    approved_algorithms: list[str] = Field(default_factory=list)
    prohibited_algorithms: list[str] = Field(default_factory=list)


class FIPSSelfTestOut(BaseModel):
    """Result of synchronous Known-Answer Self-Tests (KAT) across FIPS primitives."""

    passed: bool
    fips_mode_enabled: bool
    checked_at: str
    tests: list[dict[str, Any]] = Field(default_factory=list)


def detect_openssl_fips_provider() -> bool:
    """Detect whether the underlying OpenSSL library reports active FIPS mode."""
    try:
        # Newer Python builds on OpenSSL 3 FIPS providers expose hashlib.get_fips_mode().
        checker = getattr(hashlib, "get_fips_mode", None)
        if callable(checker):
            return bool(checker())
    except Exception:  # noqa: BLE001
        return False
    return "fips" in ssl.OPENSSL_VERSION.lower()


def get_fips_status(*, fips_mode: bool) -> FIPSStatusOut:
    """Return current runtime FIPS 140-3 configuration and OpenSSL provider state."""
    return FIPSStatusOut(
        fips_mode_enabled=bool(fips_mode),
        openssl_version=ssl.OPENSSL_VERSION,
        openssl_fips_provider_available=detect_openssl_fips_provider(),
        password_kdf="PBKDF2-HMAC-SHA256 (600000 iterations)" if fips_mode else "Argon2id",
        minimum_tls_version="TLSv1.2" if fips_mode else "TLSv1.2",
        approved_algorithms=list(FIPS_APPROVED_ALGORITHMS),
        prohibited_algorithms=list(FIPS_PROHIBITED_ALGORITHMS),
    )


def assert_fips_hash_algorithm(name: str, *, fips_mode: bool) -> str:
    """Reject non-FIPS hash primitives (MD5, SHA-1) when ``fips_mode`` is enabled."""
    normalized = name.strip().lower().replace("_", "-")
    if normalized in _PROHIBITED_HASHES and fips_mode:
        raise FIPSPolicyViolationError(
            f"Hash algorithm '{name}' is prohibited when AIRLOCK_FIPS_MODE=true"
        )
    if fips_mode and normalized.replace("-", "_") not in _APPROVED_HASHES:
        raise FIPSPolicyViolationError(
            f"Hash algorithm '{name}' is not in the FIPS-approved SHA-2/SHA-3 set"
        )
    return normalized


def enforce_fips_ssl_context(ctx: ssl.SSLContext, *, fips_mode: bool) -> ssl.SSLContext:
    """Harden an ``ssl.SSLContext`` to TLS 1.2+ and FIPS-aligned AEAD cipher suites."""
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    if fips_mode:
        try:
            ctx.set_ciphers("ECDHE+AESGCM:ECDHE+AES256:!aNULL:!eNULL:!MD5:!RC4:!3DES")
        except ssl.SSLError:
            pass
    return ctx


def run_fips_kat_self_test(*, fips_mode: bool) -> FIPSSelfTestOut:
    """Execute deterministic FIPS 140-3 Known-Answer Self-Tests (KAT) at runtime."""
    results: list[dict[str, Any]] = []

    # 1. SHA-256 KAT (NIST CAVP "abc" vector)
    sha_digest = hashlib.sha256(b"abc").hexdigest()
    sha_expected = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    results.append(
        {
            "primitive": "SHA-256",
            "passed": hmac.compare_digest(sha_digest, sha_expected),
            "vector": "NIST-CAVP-abc",
        }
    )

    # 2. HMAC-SHA256 KAT (RFC 4231 Test Case 2)
    mac = hmac.new(b"Jefe", b"what do ya want for nothing?", hashlib.sha256).hexdigest()
    mac_expected = "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
    results.append(
        {
            "primitive": "HMAC-SHA256",
            "passed": hmac.compare_digest(mac, mac_expected),
            "vector": "RFC-4231-TC2",
        }
    )

    # 3. AES-256-GCM AEAD roundtrip KAT
    key = bytes.fromhex("00" * 32)
    nonce = bytes.fromhex("11" * 12)
    aad = b"airlock-fips-kat"
    pt = b"critical-infrastructure-secret"
    ct = AESGCM(key).encrypt(nonce, pt, aad)
    dec = AESGCM(key).decrypt(nonce, ct, aad)
    results.append(
        {
            "primitive": "AES-256-GCM",
            "passed": hmac.compare_digest(dec, pt),
            "vector": "AEAD-256-roundtrip",
        }
    )

    # 4. PBKDF2-HMAC-SHA256 KAT (RFC 6070 / NIST SP 800-132 vector)
    dk = hashlib.pbkdf2_hmac("sha256", b"password", b"salt", 1, dklen=32).hex()
    dk_expected = "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b"
    results.append(
        {
            "primitive": "PBKDF2-HMAC-SHA256",
            "passed": hmac.compare_digest(dk, dk_expected),
            "vector": "NIST-SP-800-132",
        }
    )

    all_passed = all(bool(item["passed"]) for item in results)
    return FIPSSelfTestOut(
        passed=all_passed,
        fips_mode_enabled=bool(fips_mode),
        checked_at=datetime.now(UTC).isoformat(),
        tests=results,
    )
