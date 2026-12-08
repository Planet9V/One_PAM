"""Modern authenticated cryptography and TOTP helpers for Eigenia Airlock."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os

import pyotp
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

_PASSWORD_HASHER = PasswordHasher(
    time_cost=3,
    memory_cost=65536,
    parallelism=2,
)


class CryptoError(Exception):
    """Raised when envelope encryption, key decoding, or authentication fails."""


def _decode_master_key(master_key_b64: str) -> bytes:
    """Decode and validate a 256-bit base64 master key.

    Args:
        master_key_b64: URL-safe base64 encoded 32-byte key string.

    Returns:
        bytes: Raw 32-byte AES-256 key.

    Raises:
        CryptoError: If decoding fails or key length is not 32 bytes.
    """
    try:
        raw = base64.urlsafe_b64decode(master_key_b64.encode("ascii"))
    except Exception as exc:  # noqa: BLE001
        raise CryptoError("Invalid base64 master key") from exc
    if len(raw) != 32:
        raise CryptoError("Master key must decode to exactly 32 bytes (AES-256)")
    return raw


class EnvelopeCrypto:
    """Authenticated AES-256-GCM envelope encryption using per-secret DEKs.

    Every secret is encrypted with a fresh random 256-bit Data Encryption Key (DEK),
    and the DEK itself is wrapped with the deployment's Key Encryption Key (KEK).
    Zero ECB mode and zero unauthenticated padding are used.
    """

    def __init__(self, master_key_b64: str) -> None:
        """Initialize the envelope crypto engine.

        Args:
            master_key_b64: URL-safe base64 encoded 32-byte master KEK.
        """
        self._kek = AESGCM(_decode_master_key(master_key_b64))

    def encrypt_secret(self, plaintext: str, aad: str = "onepam:secret:v1") -> str:
        """Encrypt a plaintext secret into a versioned AES-256-GCM envelope.

        Args:
            plaintext: Sensitive credential or secret value to protect.
            aad: Associated authenticated data bound to both DEK and payload tags.

        Returns:
            str: Versioned envelope token prefixed with ``v1:``.
        """
        dek = os.urandom(32)
        dek_nonce = os.urandom(12)
        data_nonce = os.urandom(12)
        aad_bytes = aad.encode("utf-8")

        wrapped_dek = self._kek.encrypt(dek_nonce, dek, aad_bytes)
        ciphertext = AESGCM(dek).encrypt(data_nonce, plaintext.encode("utf-8"), aad_bytes)

        envelope = {
            "dn": base64.urlsafe_b64encode(dek_nonce).decode("ascii"),
            "wd": base64.urlsafe_b64encode(wrapped_dek).decode("ascii"),
            "cn": base64.urlsafe_b64encode(data_nonce).decode("ascii"),
            "ct": base64.urlsafe_b64encode(ciphertext).decode("ascii"),
        }
        encoded = base64.urlsafe_b64encode(json.dumps(envelope, separators=(",", ":")).encode())
        return f"v1:{encoded.decode('ascii')}"

    def decrypt_secret(self, token: str, aad: str = "onepam:secret:v1") -> str:
        """Unwrap the DEK and decrypt an authenticated ``v1:`` secret envelope.

        Args:
            token: Envelope string produced by :meth:`encrypt_secret`.
            aad: Associated authenticated data matching encryption.

        Returns:
            str: Decrypted UTF-8 plaintext secret.

        Raises:
            CryptoError: If the format is invalid, tampered, or AAD mismatches.
        """
        if not token.startswith("v1:"):
            raise CryptoError("Unsupported envelope version")
        try:
            payload = json.loads(base64.urlsafe_b64decode(token[3:].encode("ascii")))
            dek_nonce = base64.urlsafe_b64decode(payload["dn"])
            wrapped_dek = base64.urlsafe_b64decode(payload["wd"])
            data_nonce = base64.urlsafe_b64decode(payload["cn"])
            ciphertext = base64.urlsafe_b64decode(payload["ct"])
            aad_bytes = aad.encode("utf-8")
            dek = self._kek.decrypt(dek_nonce, wrapped_dek, aad_bytes)
            plaintext_bytes = AESGCM(dek).decrypt(data_nonce, ciphertext, aad_bytes)
            return plaintext_bytes.decode("utf-8")
        except (InvalidTag, KeyError, ValueError, TypeError, UnicodeDecodeError) as exc:
            raise CryptoError("Failed to verify or decrypt secret envelope") from exc


_FIPS_PBKDF2_PREFIX = "$pbkdf2-sha256$"
_FIPS_PBKDF2_ITERATIONS = 600_000


def hash_password(password: str, *, fips_mode: bool = False) -> str:
    """Hash a user password using Argon2id or FIPS 140-3 PBKDF2-HMAC-SHA256.

    Args:
        password: Raw plaintext password.
        fips_mode: When ``True``, emit FIPS-approved PBKDF2-HMAC-SHA256 (600k iterations).

    Returns:
        str: Encoded Argon2id or ``$pbkdf2-sha256$`` hash string.

    Raises:
        ValueError: If ``password`` is empty.
    """
    if not password:
        raise ValueError("Password must not be empty")
    if fips_mode:
        salt = os.urandom(16)
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt,
            _FIPS_PBKDF2_ITERATIONS,
            dklen=32,
        )
        salt_b64 = base64.urlsafe_b64encode(salt).decode("ascii")
        dk_b64 = base64.urlsafe_b64encode(dk).decode("ascii")
        return f"{_FIPS_PBKDF2_PREFIX}{_FIPS_PBKDF2_ITERATIONS}${salt_b64}${dk_b64}"
    return _PASSWORD_HASHER.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2id or PBKDF2-SHA256 hash.

    Args:
        password: Candidate plaintext password.
        password_hash: Stored Argon2id or ``$pbkdf2-sha256$`` hash string.

    Returns:
        bool: ``True`` if the password matches, ``False`` otherwise.
    """
    if not password or not password_hash:
        return False
    if password_hash.startswith(_FIPS_PBKDF2_PREFIX):
        try:
            rest = password_hash[len(_FIPS_PBKDF2_PREFIX) :]
            iter_str, salt_b64, expected_b64 = rest.split("$", 2)
            iterations = max(1, int(iter_str))
            salt = base64.urlsafe_b64decode(salt_b64.encode("ascii"))
            expected = base64.urlsafe_b64decode(expected_b64.encode("ascii"))
            derived = hashlib.pbkdf2_hmac(
                "sha256",
                password.encode("utf-8"),
                salt,
                iterations,
                dklen=len(expected),
            )
            return hmac.compare_digest(derived, expected)
        except (ValueError, TypeError):
            return False
    try:
        return _PASSWORD_HASHER.verify(password_hash, password)
    except (VerifyMismatchError, ValueError):
        return False


def generate_totp_secret() -> str:
    """Generate a random base32 TOTP secret for phone authenticator apps.

    Returns:
        str: Base32 secret compatible with Google/Microsoft Authenticator.
    """
    return pyotp.random_base32()


def generate_totp_uri(username: str, secret: str, issuer: str = "Eigenia Airlock") -> str:
    """Build an ``otpauth://`` provisioning URI for QR enrollment on phones.

    Args:
        username: Account identifier or email shown in the authenticator app.
        secret: Base32 TOTP shared secret.
        issuer: Issuer label displayed in Google/Microsoft Authenticator.

    Returns:
        str: Standard RFC 6238 ``otpauth://totp/...`` URI.
    """
    return pyotp.TOTP(secret).provisioning_uri(name=username, issuer_name=issuer)


def verify_totp_code(
    secret: str,
    code: str,
    valid_window: int = 1,
    for_time: int | None = None,
) -> bool:
    """Validate a 6-digit TOTP code against the shared base32 secret.

    Args:
        secret: Base32 TOTP shared secret.
        code: Six-digit code entered by the user.
        valid_window: Allowed 30-second step drift tolerance.
        for_time: Optional UNIX timestamp override for deterministic verification.

    Returns:
        bool: ``True`` when the 6-digit code is valid.
    """
    cleaned = code.strip().replace(" ", "")
    if not cleaned.isdigit() or len(cleaned) != 6:
        return False
    return bool(pyotp.TOTP(secret).verify(cleaned, for_time=for_time, valid_window=valid_window))
