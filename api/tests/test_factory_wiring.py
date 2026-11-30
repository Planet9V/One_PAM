"""Unit tests for vault backend selection, factory wiring, and compose configuration."""

from __future__ import annotations

from unittest.mock import AsyncMock

import pytest

from onepam.accounts.vault import LocalEnvelopeVault, OpenBaoVault, SSHCAIssuer, build_vault_backend
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app


def test_build_vault_backend_defaults_to_local_and_requires_openbao_token() -> None:
    """build_vault_backend picks LocalEnvelopeVault by default and OpenBaoVault when configured."""
    key = generate_master_key()
    crypto = EnvelopeCrypto(key)

    default_cfg = AirlockSettings(master_key=key)
    assert isinstance(build_vault_backend(default_cfg, crypto), LocalEnvelopeVault)

    bao_cfg = AirlockSettings(
        master_key=key,
        openbao_url="https://bao.eigenia.internal:8200",
        openbao_token="bao-root-token",
        openbao_mount="airlock-kv",
    )
    backend = build_vault_backend(bao_cfg, crypto)
    assert isinstance(backend, OpenBaoVault)
    assert backend.mount == "airlock-kv"

    missing_tok_cfg = AirlockSettings(
        master_key=key,
        openbao_url="https://bao.eigenia.internal:8200",
        openbao_token="",
    )
    with pytest.raises(ValueError, match="AIRLOCK_OPENBAO_TOKEN"):
        build_vault_backend(missing_tok_cfg, crypto)


def test_create_app_wires_rotator_target_dsn_ssh_ca_and_openbao() -> None:
    """create_app passes postgres_target_dsn, SSHCAIssuer, and OpenBaoVault into state."""
    key = generate_master_key()
    target_dsn = "postgresql://rotator:pw@db:5432/airlock"
    cfg = AirlockSettings(
        master_key=key,
        allowed_hosts=["testserver", "localhost"],
        openbao_url="https://bao.eigenia.internal:8200",
        openbao_token="bao-token",
        postgres_target_dsn=target_dsn,
    )
    app = create_app(settings=cfg, search_store=AsyncMock())
    state = app.state.airlock
    assert isinstance(state.vault_store.backend, OpenBaoVault)
    assert isinstance(state.rotator.ssh_ca, SSHCAIssuer)
    assert state.rotator.postgres_target_dsn == target_dsn
