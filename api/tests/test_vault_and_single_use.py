"""Tests for ltree assets, fail-closed OpenBao, 4 single-use modes, SSH CA, and StorageService."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from onepam.accounts.vault import (
    OpenBaoVault,
    SSHCAIssuer,
    VaultAccountStore,
    VaultUnavailableError,
)
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app
from onepam.storage.service import StorageService


def _make_client() -> TestClient:
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
    )
    return TestClient(create_app(settings=settings))


async def test_openbao_fails_closed_on_outage(capsys) -> None:
    """OpenBao backend MUST raise VaultUnavailableError (never fall back silently)."""
    bao = OpenBaoVault(base_url="https://bao.invalid:8200", token="root-tok")
    fake_client = AsyncMock()
    fake_client.__aenter__ = AsyncMock(return_value=fake_client)
    fake_client.__aexit__ = AsyncMock(return_value=False)
    fake_client.get = AsyncMock(side_effect=ConnectionError("connection refused"))

    with patch("onepam.accounts.vault.httpx.AsyncClient", return_value=fake_client):
        with pytest.raises(VaultUnavailableError, match="fail-closed"):
            await bao.read_secret("eu-prod/pg", "openbao://eu-prod/pg")

    assert "OpenBao fail-closed read error" in capsys.readouterr().err

    store = VaultAccountStore(backend=bao)
    fake_client.post = AsyncMock(side_effect=ConnectionError("connection refused"))
    with patch("onepam.accounts.vault.httpx.AsyncClient", return_value=fake_client):
        with pytest.raises(VaultUnavailableError):
            await store.reveal_secret("missing") if False else await bao.write_secret("a", "b")


def test_storage_service_encrypts_and_detects_tamper(tmp_path) -> None:
    """Verify AES-256-GCM encryption at rest and SHA-256 integrity checks."""
    crypto = EnvelopeCrypto(generate_master_key())
    storage = StorageService(root_dir=str(tmp_path), crypto=crypto)
    meta = storage.put_bytes(
        object_key="replays/ses-1.cast.enc",
        data=b'{"version": 2, "cmd": "ls"}\n',
        content_type="application/x-asciicast",
    )
    assert meta.encrypted is True
    assert storage.get_bytes("replays/ses-1.cast.enc") == b'{"version": 2, "cmd": "ls"}\n'

    # Corrupt digest metadata to confirm tamper guard fires
    storage._index["replays/ses-1.cast.enc"] = meta.model_copy(update={"sha256": "0" * 64})
    with pytest.raises(ValueError, match="integrity"):
        storage.get_bytes("replays/ses-1.cast.enc")


def test_ssh_ca_ephemeral_certificate_minting() -> None:
    """Verify Ed25519 SSH CA issues time-boxed principal certificates."""
    ca = SSHCAIssuer()
    cert = ca.sign_ephemeral_certificate(
        username="marco",
        asset_id="ast:k8s-ctrl",
        principal="root",
        ttl_seconds=900,
    )
    assert str(cert["certificate"]).startswith("ssh-ed25519-cert-v01@openssh.com ")
    assert cert["ttl_seconds"] == 900
    decoded = ca.verify_certificate(str(cert["certificate"]))
    assert decoded["valid_principals"] == ["root"]


def test_assets_vault_and_four_single_use_modes_end_to_end() -> None:
    """Verify ltree tree, vaulted accounts, and atomic consumption across single-use modes."""
    with _make_client() as client:
        tree = client.get("/api/v1/assets/tree")
        assert tree.status_code == 200
        assert any(node["path"] == "eigenia.ot_scada" for node in tree.json())

        assets = client.get("/api/v1/assets?zone=eu-prod")
        assert assets.status_code == 200
        assert len(assets.json()) >= 2

        accounts = client.get("/api/v1/vault/accounts")
        assert accounts.status_code == 200
        assert all("secret" not in acc for acc in accounts.json())

        # Mode 1: Single-Use ConnectionToken / one-time SSH password
        issued = client.post(
            "/api/v1/single-use/issue",
            json={
                "username": "marco",
                "asset_id": "ast:pg-core",
                "account_id": "ast:pg-core:pg_sre_jit",
                "protocol": "PostgreSQL 18",
                "mode": "connection_token",
            },
        )
        assert issued.status_code == 200
        tok = issued.json()["token_id"]
        assert issued.json()["one_time_ssh_password"].startswith("AL-")

        # Ensure backward KoKo compatibility with legacy JMS- prefix on consume
        issued_legacy = client.post(
            "/api/v1/single-use/issue",
            json={
                "username": "marco",
                "asset_id": "ast:pg-core",
                "account_id": "ast:pg-core:pg_sre_jit",
                "protocol": "PostgreSQL 18",
                "mode": "connection_token",
            },
        )
        legacy_consume = client.post(
            "/api/v1/single-use/consume",
            json={"token_id": f"JMS-{issued_legacy.json()['token_id']}"},
        )
        assert legacy_consume.status_code == 200

        first_use = client.post("/api/v1/single-use/consume", json={"token_id": tok})
        assert first_use.status_code == 200
        assert first_use.json()["secret"] == "EphemPG!Rotate#2026"

        # Second attempt MUST be rejected (410 Gone)
        second_use = client.post("/api/v1/single-use/consume", json={"token_id": tok})
        assert second_use.status_code == 410

        # Mode 2: Break-Glass Auto-Rotate
        bg = client.post(
            "/api/v1/single-use/issue",
            json={
                "username": "elena",
                "asset_id": "ast:scada-hmi",
                "account_id": "ast:scada-hmi:scada-breakglass",
                "protocol": "RDP (guacd)",
                "mode": "break_glass_rotate",
            },
        )
        assert bg.status_code == 200
        bg_tok = bg.json()["token_id"]
        bg_consume = client.post("/api/v1/single-use/consume", json={"token_id": bg_tok})
        assert bg_consume.status_code == 200
        # Secret rotated automatically on break-glass checkout -> next issue gets new secret!
        bg2 = client.post(
            "/api/v1/single-use/issue",
            json={
                "username": "elena",
                "asset_id": "ast:scada-hmi",
                "account_id": "ast:scada-hmi:scada-breakglass",
                "protocol": "RDP (guacd)",
                "mode": "connection_token",
            },
        )
        bg2_secret = client.post(
            "/api/v1/single-use/consume", json={"token_id": bg2.json()["token_id"]}
        )
        assert bg2_secret.json()["secret"] != "OT!BreakGlass#991"

        # Mode 3: Ephemeral SSH CA cert
        ca_resp = client.post(
            "/api/v1/single-use/issue",
            json={
                "username": "marco",
                "asset_id": "ast:k8s-ctrl",
                "account_id": "ast:k8s-ctrl:k8s-ops-ephem",
                "protocol": "SSH/SFTP",
                "mode": "ephemeral_ssh_ca",
            },
        )
        assert ca_resp.status_code == 200
        assert ca_resp.json()["ephemeral_cert"]["certificate"].startswith("ssh-ed25519-cert-")

        # Mode 4: Single-Use Audited Guest Share Link
        share = client.post(
            "/api/v1/single-use/shares",
            json={"session_id": "ses-1", "vendor_email": "vendor@siemens-partner.eu"},
        )
        assert share.status_code == 200
        s_json = share.json()
        joined = client.post(
            "/api/v1/single-use/shares/join",
            json={"share_id": s_json["share_id"], "verification_code": s_json["verification_code"]},
        )
        assert joined.status_code == 200
        assert joined.json()["consumed"] is True
        rejoin = client.post(
            "/api/v1/single-use/shares/join",
            json={"share_id": s_json["share_id"], "verification_code": s_json["verification_code"]},
        )
        assert rejoin.status_code == 410
