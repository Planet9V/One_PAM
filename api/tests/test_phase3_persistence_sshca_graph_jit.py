"""Phase 3 tests: OpenSSH binary CA, MinIO SigV4, PG18 shares/files, dynamic DB, graph, JIT."""

from __future__ import annotations

import asyncio
import time
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from cryptography.exceptions import InvalidSignature
from fastapi.testclient import TestClient

from onepam.accounts.drivers import OpenBaoDynamicDBDriver
from onepam.accounts.single_use import SingleUseAccessManager
from onepam.accounts.vault import (
    LocalEnvelopeVault,
    SSHCAIssuer,
    VaultAccountStore,
    VaultUnavailableError,
)
from onepam.assets.store import AssetStore
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app
from onepam.graph.engine import build_demo_critical_infra_graph
from onepam.graph.sync import GRAPH_INVALIDATION_CHANNEL, run_graph_invalidation_subscriber
from onepam.policies.store import PolicyStore
from onepam.storage.service import MinIOS3Client, StorageService
from onepam.workflows.models import JITDecisionIn, JITRequestIn
from onepam.workflows.store import WorkflowStore


class _FakeConn:
    """Minimal asyncpg connection mock recording SQL queries."""

    def __init__(self, row: dict | None = None, rows: list[dict] | None = None) -> None:
        self.queries: list[tuple[str, tuple]] = []
        self._row = row
        self._rows = rows or []

    async def execute(self, sql: str, *args):
        self.queries.append((sql.strip(), args))
        return "OK"

    async def fetch(self, sql: str, *args):
        self.queries.append((sql.strip(), args))
        return self._rows

    async def fetchrow(self, sql: str, *args):
        self.queries.append((sql.strip(), args))
        return self._row


class _FakeAcquire:
    def __init__(self, conn: _FakeConn) -> None:
        self._conn = conn

    async def __aenter__(self) -> _FakeConn:
        return self._conn

    async def __aexit__(self, *_args) -> bool:
        return False


class _FakePool:
    def __init__(self, conn: _FakeConn) -> None:
        self._conn = conn

    def acquire(self) -> _FakeAcquire:
        return _FakeAcquire(self._conn)


def test_openssh_binary_certificate_roundtrip_and_tamper_detection() -> None:
    """Mint an OpenSSH wire-format cert and cryptographically verify & reject tampering."""
    ca = SSHCAIssuer()
    pub = ca.ca_public_key_openssh()
    assert pub.startswith("ssh-ed25519 ")

    cert = ca.sign_ephemeral_certificate(
        username="marco",
        asset_id="ast:k8s-ctrl",
        principal="k8s-admin",
        ttl_seconds=600,
    )
    cert_line = str(cert["certificate"])
    assert cert_line.startswith("ssh-ed25519-cert-v01@openssh.com ")
    assert "BEGIN OPENSSH PRIVATE KEY" in str(cert["ephemeral_private_key_pem"])

    parsed = ca.verify_certificate(cert_line)
    assert parsed["valid_principals"] == ["k8s-admin"]
    assert parsed["cert_type"] == 1
    assert parsed["serial"] == cert["serial"]

    # Corrupt a character inside base64 payload and ensure signature verification rejects it
    prefix, b64_blob, comment = cert_line.split(" ", 2)
    flip = "A" if b64_blob[20] != "A" else "B"
    tampered = f"{prefix} {b64_blob[:20]}{flip}{b64_blob[21:]} {comment}"
    with pytest.raises((ValueError, InvalidSignature)):
        ca.verify_certificate(tampered)


async def test_minio_sigv4_storage_and_pg_persistence(tmp_path) -> None:
    """Verify AWS SigV4 header signing, MinIO PUT/GET, and PG18 stored_files persistence."""
    crypto = EnvelopeCrypto(generate_master_key())
    minio = MinIOS3Client(
        endpoint="http://minio.local:9000",
        access_key="airlock-key",
        secret_key="airlock-secret",
        bucket="airlock-replays",
    )
    headers = minio.sign_v4_headers(
        method="PUT",
        path="/airlock-replays/replays/ses-9.cast.enc",
        payload=b"encrypted-data",
        content_type="application/json",
    )
    assert "AWS4-HMAC-SHA256 Credential=airlock-key/" in headers["Authorization"]
    assert "x-amz-date" in headers

    fake_conn = _FakeConn()
    storage = StorageService(root_dir=str(tmp_path), crypto=crypto, minio_client=minio)
    storage.attach_pool(_FakePool(fake_conn))

    resp_put = MagicMock()
    resp_put.raise_for_status = MagicMock()
    resp_get = MagicMock()
    resp_get.raise_for_status = MagicMock()
    fake_http = AsyncMock()
    fake_http.__aenter__ = AsyncMock(return_value=fake_http)
    fake_http.__aexit__ = AsyncMock(return_value=False)
    fake_http.put = AsyncMock(return_value=resp_put)

    with patch("onepam.storage.service.httpx.AsyncClient", return_value=fake_http):
        meta = await storage.put_bytes_async(
            object_key="replays/ses-9.cast.enc",
            data=b'{"version":2}\n',
            content_type="application/x-asciicast",
        )
    assert meta.storage_uri == "s3://airlock-replays/replays/ses-9.cast.enc"
    assert any("INSERT INTO stored_files" in sql for sql, _ in fake_conn.queries)

    # Clear memory caches and confirm MinIO GET path restores & verifies integrity
    raw_env = storage._memory_blobs.pop("replays/ses-9.cast.enc")
    resp_get.content = raw_env.encode("utf-8")
    fake_http.get = AsyncMock(return_value=resp_get)
    with patch("onepam.storage.service.httpx.AsyncClient", return_value=fake_http):
        restored = await storage.get_bytes_async("replays/ses-9.cast.enc")
    assert restored == b'{"version":2}\n'


async def test_guest_shares_pg_persistence_and_routes() -> None:
    """Verify pam_guest_shares PG persistence and GET/DELETE share lifecycle routes."""
    crypto = EnvelopeCrypto(generate_master_key())
    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    mgr = SingleUseAccessManager(vault_store=vault, ssh_ca=SSHCAIssuer(), redis_url="")
    conn = _FakeConn()
    mgr.attach_pool(_FakePool(conn))

    share = await mgr.issue_guest_share_async(
        session_id="ses-42",
        host_username="elena",
        vendor_email="audit@tuv.eu",
        ttl_seconds=600,
    )
    assert share.share_id.startswith("shr_")
    assert any("INSERT INTO pam_guest_shares" in sql for sql, _ in conn.queries)

    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
    )
    with TestClient(create_app(settings=settings)) as client:
        issued = client.post(
            "/api/v1/single-use/shares",
            json={"session_id": "ses-77", "vendor_email": "partner@siemens.eu"},
        ).json()
        get_resp = client.get(f"/api/v1/single-use/shares/{issued['share_id']}")
        assert get_resp.status_code == 200
        assert "verification_code" not in get_resp.json()
        del_resp = client.delete(f"/api/v1/single-use/shares/{issued['share_id']}")
        assert del_resp.status_code == 200
        assert del_resp.json()["revoked"] is True


async def test_openbao_dynamic_db_driver_success_and_fail_closed() -> None:
    """Verify dynamic PG lease issuance and fail-closed error handling."""
    driver = OpenBaoDynamicDBDriver(
        base_url="https://bao.internal:8200",
        token="root-token",
    )
    ok_resp = MagicMock()
    ok_resp.raise_for_status = MagicMock()
    ok_resp.json = MagicMock(
        return_value={
            "lease_id": "database/creds/pg-readonly/abc123",
            "lease_duration": 900,
            "data": {"username": "v-root-pg-1", "password": "ephemeral-secret"},
        }
    )
    fake_http = AsyncMock()
    fake_http.__aenter__ = AsyncMock(return_value=fake_http)
    fake_http.__aexit__ = AsyncMock(return_value=False)
    fake_http.get = AsyncMock(return_value=ok_resp)
    fake_http.put = AsyncMock(return_value=ok_resp)

    with patch("httpx.AsyncClient", return_value=fake_http):
        creds = await driver.issue_dynamic_credentials(role="pg-readonly", ttl_seconds=900)
        await driver.revoke_lease("database/creds/pg-readonly/abc123")
    assert creds["username"] == "v-root-pg-1"
    assert creds["lease_id"] == "database/creds/pg-readonly/abc123"

    down_driver = OpenBaoDynamicDBDriver(base_url="", token="")
    with pytest.raises(VaultUnavailableError, match="not configured"):
        await down_driver.issue_dynamic_credentials(role="pg-readonly")


async def test_graph_materialization_and_redis_subscriber() -> None:
    """Verify store materialization adds live edges and Redis listener triggers callback."""
    engine = build_demo_critical_infra_graph()
    assets = AssetStore()
    crypto = EnvelopeCrypto(generate_master_key())
    from onepam.accounts.vault import LocalEnvelopeVault

    vault = VaultAccountStore(backend=LocalEnvelopeVault(crypto))
    policies = PolicyStore()
    workflows = WorkflowStore()

    req = workflows.submit_request(
        JITRequestIn(
            requester="lukas",
            asset_id="ast:pg-core",
            zone="eu-prod",
            workflow_id="wf-prod-jit-2h",
            ticket_ref="JIRA-882",
            reason="Schema inspection",
        )
    )
    workflows.decide_request(
        req.id, JITDecisionIn(approver="sec-lead", decision="approve")
    )
    engine.materialize_from_stores(
        asset_store=assets,
        vault_store=vault,
        policy_store=policies,
        workflow_store=workflows,
    )
    paths = engine.find_access_paths("usr:lukas", "ast:pg-core")
    assert paths == [["usr:lukas", "ast:pg-core"]]

    seen: list[str] = []

    class _FakePubSub:
        async def subscribe(self, _chan: str) -> None:
            return None

        async def listen(self):
            yield {"type": "message", "channel": GRAPH_INVALIDATION_CHANNEL, "data": b"asset:new"}
            raise asyncio.CancelledError

        async def aclose(self) -> None:
            return None

    class _FakeRedis:
        def pubsub(self):
            return _FakePubSub()

        async def aclose(self) -> None:
            return None

    with (
        patch("onepam.graph.sync.aioredis.from_url", return_value=_FakeRedis()),
        pytest.raises(asyncio.CancelledError),
    ):
        await run_graph_invalidation_subscriber("redis://fake:6379/0", seen.append)
    assert seen == ["asset:new"]


def test_jit_chatops_dispatch_and_expiry_reaper_kills_koko_session() -> None:
    """Verify JIT submit dispatches ChatOps webhook and expiry reaper queues KoKo kill."""
    settings = AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        chatops_webhook_url="https://chatops.example.eu/hook",
    )
    with (
        patch(
            "onepam.routes.workflows.ChatOpsDispatcher.dispatch_webhook",
            new=AsyncMock(return_value=True),
        ) as mock_hook,
        TestClient(create_app(settings=settings)) as client,
    ):
        resp = client.post(
            "/api/v1/jit/requests",
            json={
                "requester": "marco",
                "asset_id": "ast:pg-core",
                "zone": "eu-prod",
                "workflow_id": "wf-prod-jit-2h",
                "ticket_ref": "CHG-101",
                "reason": "Analyze lock wait",
            },
        )
        assert resp.status_code == 200
        mock_hook.assert_awaited_once()
        req_id = resp.json()["id"]

        # Approve and backdate expires_at so reaper marks it expired & queues KoKo kill
        dec = client.post(
            f"/api/v1/jit/requests/{req_id}/decide",
            json={"approver": "sec-lead", "decision": "approve"},
        )
        assert dec.status_code == 200
        wf_store = client.app.state.airlock.workflow_store
        wf_store._requests[req_id] = wf_store._requests[req_id].model_copy(
            update={"expires_at": int(time.time()) - 10}
        )
        client.app.state.airlock.koko_active_sessions["ses-jit-99"] = {
            "user": "marco",
            "asset": "ast:pg-core",
            "account": "pg_sre_jit",
            "protocol": "ssh",
        }

        reaped = client.post("/api/v1/jit/reap")
        assert reaped.status_code == 200
        assert req_id in reaped.json()["expired_request_ids"]
        assert "ses-jit-99" in reaped.json()["killed_session_ids"]
        assert "ses-jit-99" in client.app.state.airlock.koko_kill_queue
