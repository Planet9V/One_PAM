"""Unit tests for the client onboarding Kanban board blueprint."""

from __future__ import annotations

from onepam.board.catalog import build_default_onboarding_board
from onepam.graph.engine import build_demo_critical_infra_graph


def test_board_has_five_columns_and_valid_links() -> None:
    """Verify all 5 Kanban columns exist and every card/link reference is valid."""
    board = build_default_onboarding_board("Acme Grid NL")
    assert board.organization == "Acme Grid NL"
    assert board.editable_mode == "client_draft"
    assert [col.id for col in board.columns] == [
        "identities",
        "paths",
        "protocols",
        "assets",
        "sentinel",
    ]

    all_cards = [card for col in board.columns for card in col.cards]
    card_ids = {card.id for card in all_cards}
    graph_nodes = build_demo_critical_infra_graph().node_ids()

    assert len(all_cards) >= 10
    for card in all_cards:
        assert set(card.linked_ids).issubset(card_ids)
        if card.graph_node_id is not None:
            assert card.graph_node_id in graph_nodes

    for link in board.links:
        assert link.source_card_id in card_ids
        assert link.target_card_id in card_ids
