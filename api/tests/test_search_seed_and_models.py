"""Unit tests for session history seed records and catalog document builders."""

from __future__ import annotations

from onepam.search.seed import build_catalog_documents, build_seed_sessions


def test_seed_sessions_cover_full_chronological_history() -> None:
    """Verify seed sessions include multiple events and critical-infra protocols."""
    sessions = build_seed_sessions()
    assert len(sessions) == 4
    keys = {s.session_key for s in sessions}
    assert {"SES-OT-2026-001", "SES-PG-2026-002", "SES-K8S-2026-003", "SES-SSH-2026-004"} == keys
    total_events = sum(len(s.events) for s in sessions)
    assert total_events == 16


def test_catalog_documents_cover_kanban_and_graph() -> None:
    """Verify catalog documents include both Kanban cards and NetworkX entities."""
    docs = build_catalog_documents("Eigenia Critical Infrastructure")
    keys = {str(d["doc_key"]) for d in docs}
    assert any(k.startswith("kanban:") for k in keys)
    assert any(k.startswith("graph:") for k in keys)
    assert len(docs) >= 20
