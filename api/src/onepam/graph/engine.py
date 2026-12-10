"""NetworkX-backed privilege graph engine for Eigenia Airlock."""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

import networkx as nx
from pydantic import BaseModel

_TIER_X: dict[str, int] = {
    "user": 40,
    "agent": 40,
    "role": 320,
    "jit": 320,
    "gateway": 620,
    "account": 620,
    "asset": 920,
}


class GraphEntity(BaseModel):
    """Node metadata inside the single-tenant privilege graph.

    Attributes:
        id: Unique node identifier.
        kind: Entity category (``user``, ``agent``, ``role``, ``jit``, ``gateway``,
            ``account``, ``asset``).
        label: Human-readable display label.
        zone: Network zone or domain label.
        risk: Static criticality or risk score (0–100).
        protocol: Primary protocol associated with the entity (if applicable).
        auth_mode: Authentication mechanism (e.g., ``OIDC+Passkey``, ``TOTP 6-Digit``).
    """

    id: str
    kind: str
    label: str
    zone: str = "default"
    risk: int = 0
    protocol: str = ""
    auth_mode: str = ""


class AccessGraphEngine:
    """Computes effective access paths, choke points, and React Flow topologies."""

    def __init__(self) -> None:
        """Initialize an empty directed privilege graph."""
        self._graph: nx.DiGraph = nx.DiGraph()
        self._high_risk_zones: set[str] = {
            "ot-scada",
            "ot-substation",
            "ot-ems",
            "ot-derms",
            "ot-wtp",
            "ot-l1-sis",
            "ot-l2-plc",
        }
        self._approval_zone_prefixes: tuple[str, ...] = ("ot", "coop.", "plant.", "water.")

    def configure_sector_zones(
        self,
        *,
        high_risk_zones: list[str] | tuple[str, ...],
        approval_zone_prefixes: list[str] | tuple[str, ...],
    ) -> None:
        """Update graph risk and approval zone rules from the active Sector Pack."""
        if high_risk_zones:
            self._high_risk_zones = {z.strip().lower() for z in high_risk_zones}
        if approval_zone_prefixes:
            self._approval_zone_prefixes = tuple(
                p.strip().lower() for p in approval_zone_prefixes if p.strip()
            )

    def add_entity(
        self,
        node_id: str,
        kind: str,
        label: str,
        zone: str = "default",
        risk: int = 0,
        protocol: str = "",
        auth_mode: str = "",
    ) -> None:
        """Add or update an entity node in the privilege graph.

        Args:
            node_id: Unique node identifier.
            kind: Entity category used for layout tiering and filtering.
            label: Human-readable node label.
            zone: Security zone or critical infrastructure domain.
            risk: Node criticality score from 0 to 100.
            protocol: Primary protocol associated with this node.
            auth_mode: Authentication mode or verification requirement.
        """
        entity = GraphEntity(
            id=node_id,
            kind=kind,
            label=label,
            zone=zone,
            risk=risk,
            protocol=protocol,
            auth_mode=auth_mode,
        )
        self._graph.add_node(node_id, **entity.model_dump())

    def add_edge(
        self,
        source: str,
        target: str,
        relation: str,
        *,
        standing: bool = True,
        requires_mfa: bool = False,
        requires_approval: bool = False,
    ) -> None:
        """Add a directed privilege or network reachability edge.

        Args:
            source: Upstream node ID.
            target: Downstream node ID.
            relation: Edge label (e.g., ``member_of``, ``jit_grant``, ``ssh_ca``).
            standing: ``True`` for permanent privileges, ``False`` for JIT/ephemeral.
            requires_mfa: Whether traversing this edge enforces step-up MFA.
            requires_approval: Whether traversing requires human approval.
        """
        self._graph.add_edge(
            source,
            target,
            relation=relation,
            standing=standing,
            requires_mfa=requires_mfa,
            requires_approval=requires_approval,
        )

    def remove_entities(self, node_ids: Iterable[str]) -> int:
        """Remove entities and their incident edges from the privilege graph.

        Args:
            node_ids: Node identifiers to delete if currently present.

        Returns:
            int: Count of nodes removed.
        """
        removed = 0
        for node_id in node_ids:
            if node_id in self._graph:
                self._graph.remove_node(node_id)
                removed += 1
        return removed

    def node_ids(self) -> set[str]:
        """Return the set of all node IDs currently in the graph.

        Returns:
            set[str]: All node identifiers.
        """
        return set(self._graph.nodes)

    def find_access_paths(
        self,
        source_id: str,
        target_id: str,
        max_depth: int = 8,
    ) -> list[list[str]]:
        """Enumerate all simple privilege paths between two nodes.

        Args:
            source_id: Starting identity (user or AI MCP agent).
            target_id: Destination asset or account.
            max_depth: Maximum hop depth to search.

        Returns:
            list[list[str]]: List of node-ID chains from source to target.
        """
        if source_id not in self._graph or target_id not in self._graph:
            return []
        return list(nx.all_simple_paths(self._graph, source_id, target_id, cutoff=max_depth))

    def compute_choke_points(self, top_k: int = 5) -> list[dict[str, Any]]:
        """Identify high-centrality intermediary nodes (choke points / blast radius).

        Args:
            top_k: Maximum number of choke points to return.

        Returns:
            list[dict[str, Any]]: Ranked nodes with ``id``, ``label``, ``kind``,
                ``zone``, and ``centrality``.
        """
        if self._graph.number_of_nodes() == 0:
            return []
        centrality = nx.betweenness_centrality(self._graph, normalized=True)
        ranked = sorted(centrality.items(), key=lambda item: item[1], reverse=True)
        results: list[dict[str, Any]] = []
        for node_id, score in ranked:
            data = self._graph.nodes[node_id]
            if score <= 0 and len(results) >= top_k:
                continue
            results.append(
                {
                    "id": node_id,
                    "label": data.get("label", node_id),
                    "kind": data.get("kind", "unknown"),
                    "zone": data.get("zone", "default"),
                    "centrality": round(score, 4),
                }
            )
            if len(results) >= top_k:
                break
        return results

    def standing_edge_count(self) -> int:
        """Count permanent (non-JIT) edges present in the graph.

        Returns:
            int: Number of edges with ``standing=True``.
        """
        return sum(1 for _, _, attrs in self._graph.edges(data=True) if attrs.get("standing", True))

    def compute_minimum_node_cut(self, source_id: str, target_id: str) -> list[str]:
        """Compute minimum disconnecting node set between an identity and target asset."""
        if source_id not in self._graph or target_id not in self._graph:
            return []
        if not nx.has_path(self._graph, source_id, target_id):
            return []
        if self._graph.has_edge(source_id, target_id):
            return [source_id]
        try:
            cut = nx.minimum_node_cut(self._graph, source_id, target_id)
            return sorted(str(n) for n in cut)
        except Exception:
            return []

    def convert_edge_to_jit(self, source: str, target: str) -> bool:
        """Convert a standing privilege edge into an ephemeral JIT / approval-gated edge."""
        if not self._graph.has_edge(source, target):
            return False
        attrs = self._graph.edges[source, target]
        attrs["standing"] = False
        attrs["requires_mfa"] = True
        attrs["requires_approval"] = True
        return True

    def import_shadow_paths(self, provider: str, records: list[dict[str, str]]) -> int:
        """Ingest read-only AD/K8s/Cloud shadow privilege paths into the graph."""
        added = 0
        for rec in records:
            src = rec.get("source_id", "").strip()
            dst = rec.get("target_id", "").strip()
            rel = rec.get("relation", f"{provider}:shadow").strip()
            if not src or not dst:
                continue
            if src not in self._graph:
                self.add_entity(src, "user", rec.get("source_label", src), zone=provider, risk=40)
            if dst not in self._graph:
                self.add_entity(dst, "asset", rec.get("target_label", dst), zone=provider, risk=80)
            self.add_edge(src, dst, rel, standing=True, requires_mfa=False)
            added += 1
        return added

    def simulate_policy_diff(
        self,
        *,
        add_edges: list[tuple[str, str, str]] | None = None,
        remove_edges: list[tuple[str, str]] | None = None,
    ) -> dict[str, Any]:
        """Run a non-mutating What-If simulation returning path and choke-point deltas."""
        before_standing = self.standing_edge_count()
        before_choke = {cp["id"]: cp["centrality"] for cp in self.compute_choke_points(top_k=5)}
        sim = AccessGraphEngine()
        sim._graph = self._graph.copy()

        for src, dst in remove_edges or []:
            if sim._graph.has_edge(src, dst):
                sim._graph.remove_edge(src, dst)
        for src, dst, rel in add_edges or []:
            if src in sim._graph and dst in sim._graph:
                sim.add_edge(src, dst, rel, standing=False, requires_mfa=True)

        after_choke = sim.compute_choke_points(top_k=5)
        return {
            "before_standing_edges": before_standing,
            "after_standing_edges": sim.standing_edge_count(),
            "standing_delta": sim.standing_edge_count() - before_standing,
            "before_edge_count": self._graph.number_of_edges(),
            "after_edge_count": sim._graph.number_of_edges(),
            "before_choke_scores": before_choke,
            "after_choke_points": after_choke,
        }

    def to_react_flow(self) -> dict[str, Any]:
        """Serialize the graph into deterministic ``@xyflow/react`` nodes and edges.

        Returns:
            dict[str, Any]: Dictionary containing ``nodes``, ``edges``, and ``summary`` metrics.
        """
        tier_counts: dict[str, int] = {}
        nodes: list[dict[str, Any]] = []
        for node_id, attrs in self._graph.nodes(data=True):
            kind = str(attrs.get("kind", "asset"))
            idx = tier_counts.get(kind, 0)
            tier_counts[kind] = idx + 1
            x_pos = _TIER_X.get(kind, 620)
            y_pos = 40 + idx * 125
            nodes.append(
                {
                    "id": node_id,
                    "position": {"x": x_pos, "y": y_pos},
                    "data": {
                        "label": attrs.get("label", node_id),
                        "kind": kind,
                        "zone": attrs.get("zone", "default"),
                        "risk": attrs.get("risk", 0),
                        "protocol": attrs.get("protocol", ""),
                        "auth_mode": attrs.get("auth_mode", ""),
                    },
                }
            )

        edges: list[dict[str, Any]] = []
        for source, target, attrs in self._graph.edges(data=True):
            standing = bool(attrs.get("standing", True))
            edges.append(
                {
                    "id": f"{source}->{target}",
                    "source": source,
                    "target": target,
                    "label": attrs.get("relation", "access"),
                    "animated": not standing,
                    "data": {
                        "standing": standing,
                        "requires_mfa": bool(attrs.get("requires_mfa", False)),
                        "requires_approval": bool(attrs.get("requires_approval", False)),
                    },
                }
            )

        return {
            "nodes": nodes,
            "edges": edges,
            "summary": {
                "node_count": len(nodes),
                "edge_count": len(edges),
                "standing_edges": self.standing_edge_count(),
                "jit_edges": len(edges) - self.standing_edge_count(),
            },
        }

    def materialize_from_stores(
        self,
        *,
        asset_store: Any = None,
        vault_store: Any = None,
        policy_store: Any = None,
        workflow_store: Any = None,
    ) -> None:
        """Re-materialize live assets, policies, vaulted accounts, and approved JIT edges."""
        if asset_store is not None:
            for asset in asset_store.list_assets():
                risk_val = 95 if asset.zone.strip().lower() in self._high_risk_zones else 80
                proto = asset.protocols[0] if asset.protocols else "SSH/SFTP"
                self.add_entity(
                    asset.id,
                    "asset",
                    asset.name,
                    zone=asset.zone,
                    risk=risk_val,
                    protocol=proto,
                    auth_mode="JIT + Policy ACL",
                )

        if vault_store is not None:
            for acc in vault_store.list_accounts():
                acc_node = f"acc:{acc.id}"
                self.add_entity(
                    acc_node,
                    "account",
                    f"{acc.username} ({acc.vault_backend})",
                    zone="vault",
                    risk=65 if acc.privileged else 30,
                    protocol=acc.vault_backend,
                    auth_mode="Auto-Rotate" if acc.auto_rotate_after_use else "Vaulted",
                )
                if acc.asset_id in self._graph:
                    self.add_edge(
                        acc_node,
                        acc.asset_id,
                        "vault-credential",
                        standing=False,
                        requires_mfa=True,
                    )

        if policy_store is not None:
            for rule in policy_store.asset_permissions.values():
                if not rule.enabled:
                    continue
                subj_slug = rule.subject.lower().replace(" ", "-").replace("*", "all")
                role_node = f"role:{subj_slug}"
                self.add_entity(
                    role_node,
                    "role",
                    rule.subject,
                    zone=rule.ltree_prefix,
                    risk=45,
                    protocol="AssetPermission",
                    auth_mode=rule.ltree_prefix,
                )
                target_ids = (
                    [rule.asset_id]
                    if rule.asset_id != "*"
                    else [
                        nid
                        for nid, data in self._graph.nodes(data=True)
                        if data.get("kind") == "asset"
                    ]
                )
                for target_id in target_ids:
                    if target_id in self._graph:
                        prefix_lower = rule.ltree_prefix.strip().lower()
                        needs_approval = any(
                            pref in prefix_lower for pref in self._approval_zone_prefixes
                        )
                        self.add_edge(
                            role_node,
                            target_id,
                            f"acl:{','.join(rule.actions[:2])}",
                            standing=False,
                            requires_mfa=True,
                            requires_approval=needs_approval,
                        )

        if workflow_store is not None:
            for req in workflow_store.list_requests():
                if req.status != "approved":
                    continue
                user_node = f"usr:{req.requester}"
                if user_node not in self._graph:
                    self.add_entity(
                        user_node,
                        "user",
                        req.requester,
                        zone="corp-idp",
                        risk=25,
                        protocol="JIT",
                    )
                if req.asset_id in self._graph:
                    self.add_edge(
                        user_node,
                        req.asset_id,
                        f"jit:{req.ticket_ref}",
                        standing=False,
                        requires_mfa=True,
                        requires_approval=True,
                    )


def build_demo_critical_infra_graph() -> AccessGraphEngine:
    """Build a representative critical-infrastructure privilege graph for Phase 0.

    Returns:
        AccessGraphEngine: Populated graph covering OT-SCADA, EU-Prod DB, K8s, and MCP.
    """
    engine = AccessGraphEngine()
    engine.add_entity(
        "usr:elena",
        "user",
        "Elena (OT Lead)",
        zone="corp-idp",
        risk=25,
        protocol="LDAP/AD",
        auth_mode="TOTP 6-Digit + Passkey",
    )
    engine.add_entity(
        "usr:marco",
        "user",
        "Marco (SRE)",
        zone="corp-idp",
        risk=20,
        protocol="OIDC + RADIUS",
        auth_mode="Passkey + TOTP",
    )
    engine.add_entity(
        "agt:claude-mcp",
        "agent",
        "Claude MCP Agent",
        zone="ai-plane",
        risk=35,
        protocol="MCP",
        auth_mode="OAuth 2.1 PKCE",
    )

    engine.add_entity(
        "role:sre-jit",
        "role",
        "JIT Prod Role",
        zone="eu-prod",
        risk=45,
        protocol="JIT Policy",
        auth_mode="Auto-Expire 2h",
    )
    engine.add_entity(
        "jit:scada-win",
        "jit",
        "JIT OT Break-Glass",
        zone="ot-scada",
        risk=75,
        protocol="4-Eyes Approval",
        auth_mode="Single-Use Password",
    )

    engine.add_entity(
        "gw:eu-bastion",
        "gateway",
        "EU-West KoKo Bastion",
        zone="dmz",
        risk=65,
        protocol="SSH/SFTP + K8s",
        auth_mode="OpenBao SSH CA",
    )
    engine.add_entity(
        "gw:ot-airgap",
        "gateway",
        "OT Airlock Jumpbox",
        zone="ot-dmz",
        risk=85,
        protocol="RDP (guacd) + WinRM",
        auth_mode="Single-Use Token",
    )

    engine.add_entity(
        "ast:pg-core",
        "asset",
        "EU-Prod Postgres 18",
        zone="eu-prod",
        risk=90,
        protocol="PostgreSQL 18",
        auth_mode="Dynamic Role",
    )
    engine.add_entity(
        "ast:k8s-ctrl",
        "asset",
        "K8s Control Plane",
        zone="eu-prod",
        risk=95,
        protocol="K8s",
        auth_mode="Scoped Audit Shell",
    )
    engine.add_entity(
        "ast:scada-hmi",
        "asset",
        "Water SCADA HMI",
        zone="ot-scada",
        risk=100,
        protocol="RDP (guacd)",
        auth_mode="Auto-Rotate on Close",
    )

    engine.add_edge("usr:marco", "role:sre-jit", "oidc+passkey", standing=False, requires_mfa=True)
    engine.add_edge("agt:claude-mcp", "role:sre-jit", "oauth2-pkce (read)", standing=False)
    engine.add_edge(
        "usr:elena",
        "jit:scada-win",
        "4-eyes+totp",
        standing=False,
        requires_mfa=True,
        requires_approval=True,
    )

    engine.add_edge("role:sre-jit", "gw:eu-bastion", "ssh-cert (15m)", standing=False)
    engine.add_edge(
        "jit:scada-win",
        "gw:ot-airgap",
        "single-use-token",
        standing=False,
        requires_mfa=True,
        requires_approval=True,
    )

    engine.add_edge("gw:eu-bastion", "ast:pg-core", "dynamic-pg-role", standing=False)
    engine.add_edge("gw:eu-bastion", "ast:k8s-ctrl", "kubectl-audit", standing=False)
    engine.add_edge(
        "gw:ot-airgap",
        "ast:scada-hmi",
        "rdp+sentinel-kill",
        standing=False,
        requires_approval=True,
    )
    return engine
