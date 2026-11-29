"""Unit tests for AirlockSettings validation and single-tenant configuration."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from onepam.core.config import SUPPORTED_LOCALES, AirlockSettings, generate_master_key


def test_default_settings_are_single_tenant_and_eu_scoped() -> None:
    """Verify default AirlockSettings enforce single-tenant mode and 6 EU locales."""
    cfg = AirlockSettings()
    assert cfg.brand_name == "Eigenia Airlock"
    assert cfg.tenant_mode == "single"
    assert cfg.supported_locales == ("en", "nl", "de", "fr", "it", "es")
    assert cfg.supported_locales == SUPPORTED_LOCALES
    assert cfg.verify_ssl is True
    assert "*" not in cfg.allowed_hosts


def test_rejects_unsupported_locale() -> None:
    """Reject locale codes outside the approved six-language set."""
    with pytest.raises(ValidationError):
        AirlockSettings(supported_locales=("en", "zh"))


def test_rejects_empty_or_wildcard_allowed_hosts() -> None:
    """Reject wildcard or empty host allowlists."""
    with pytest.raises(ValidationError):
        AirlockSettings(allowed_hosts=["*"])
    with pytest.raises(ValidationError):
        AirlockSettings(allowed_hosts=[])


def test_generate_master_key_produces_32_bytes() -> None:
    """Verify generated master key decodes to 256 bits."""
    import base64

    key = generate_master_key()
    assert len(base64.urlsafe_b64decode(key)) == 32
