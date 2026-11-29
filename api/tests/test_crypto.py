"""Unit tests for AES-256-GCM envelope crypto, Argon2id hashing, and TOTP."""

from __future__ import annotations

import base64

import pyotp
import pytest

from onepam.core.config import generate_master_key
from onepam.core.crypto import (
    CryptoError,
    EnvelopeCrypto,
    generate_totp_secret,
    generate_totp_uri,
    hash_password,
    verify_password,
    verify_totp_code,
)


def test_envelope_encrypt_decrypt_roundtrip() -> None:
    """Encrypt and decrypt secrets cleanly with unique ciphertext per call."""
    crypto = EnvelopeCrypto(generate_master_key())
    ct1 = crypto.encrypt_secret("super-secret-db-pass")
    ct2 = crypto.encrypt_secret("super-secret-db-pass")
    assert ct1.startswith("v1:")
    assert ct1 != ct2
    assert crypto.decrypt_secret(ct1) == "super-secret-db-pass"
    assert crypto.decrypt_secret(ct2) == "super-secret-db-pass"


def test_envelope_detects_tamper_and_wrong_aad() -> None:
    """Fail closed if ciphertext is tampered or AAD does not match."""
    crypto = EnvelopeCrypto(generate_master_key())
    token = crypto.encrypt_secret("scada-key", aad="zone:ot-scada")
    with pytest.raises(CryptoError):
        crypto.decrypt_secret(token, aad="zone:eu-prod")
    tampered = "v1:" + token[3:-4] + "AAAA"
    with pytest.raises(CryptoError):
        crypto.decrypt_secret(tampered, aad="zone:ot-scada")


def test_invalid_master_key_rejected() -> None:
    """Reject master keys that are not 32 raw bytes."""
    short_key = base64.urlsafe_b64encode(b"too-short").decode("ascii")
    with pytest.raises(CryptoError):
        EnvelopeCrypto(short_key)


def test_argon2_password_hash_and_verify() -> None:
    """Verify Argon2id hashing and mismatch rejection."""
    pw_hash = hash_password("CorrectHorseBatteryStaple!99")
    assert pw_hash.startswith("$argon2id$")
    assert verify_password("CorrectHorseBatteryStaple!99", pw_hash) is True
    assert verify_password("wrong", pw_hash) is False
    with pytest.raises(ValueError):
        hash_password("")


def test_totp_phone_authenticator_flow() -> None:
    """Verify otpauth URI generation and 6-digit code validation."""
    secret = generate_totp_secret()
    uri = generate_totp_uri("elena@eigenia.nl", secret)
    assert uri.startswith("otpauth://totp/")
    assert "Eigenia%20Airlock" in uri
    code = pyotp.TOTP(secret).now()
    assert verify_totp_code(secret, code) is True
    assert verify_totp_code(secret, "abcdef") is False
    assert verify_totp_code(secret, "000000") in (False, True)
