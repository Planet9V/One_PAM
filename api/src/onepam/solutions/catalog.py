"""Sector-pack-backed business variation catalog & strict allowlisted artifact resolver."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from onepam import __version__
from onepam.packs.loader import load_sector_pack
from onepam.solutions.models import (
    SolutionArtifactOut,
    SolutionDetailOut,
    SolutionPricingTier,
    SolutionSummaryOut,
    SolutionTamSamSom,
)

SOLUTION_DEFINITIONS: dict[str, dict[str, Any]] = {
    "electric-coop": {
        "slug": "electric-coop",
        "pack_id": "electric_coop",
        "brand_name": "Eigenia Airlock Grid",
        "vertical_title": "Electric Cooperatives, Munis & G&T Fleets",
        "buyer_persona": "Co-op GM, CIO & Substation OT Engineer",
        "tagline": (
            "Zero-inbound-port remote substation access, NERC CIP evidence automation, "
            "and multi-co-op G&T fleet governance."
        ),
        "accent_hex": "#e85a0c",
        "secondary_hex": "#1d4ed8",
        "headline_kpi": "0 inbound firewall ports · <30s HA · NERC CIP-003/005/010/015",
        "deck_filename": "Airlock-Grid-Pitch-Deck-v2.4.pptx",
        "problem_statement": (
            "Rural distribution co-ops and G&T utilities rely on dozens of external SCADA, "
            "protective-relay, and DERMS vendors while facing strict NERC CIP mandates with "
            "lean IT/OT teams. Shared VPNs fail CIP audits, while blind session kills risk "
            "bricking SEL relays mid-flash."
        ),
        "solution_pillars": [
            {
                "title": "Outbound airlock-edge Substation Tunnels",
                "detail": (
                    "Substation edge agents dial outbound over TLS/443 with CIDR allowlists, "
                    "proxying SSH, acSELerator EWS RDP, Serial RFC 2217 & HTTPS with zero "
                    "inbound ports."
                ),
            },
            {
                "title": "Physical-Safe OT Soft-Exit Guard",
                "detail": (
                    "Intercepts DNP3/IEC 61850 breaker trips and relay CID wipes via Dual Warning "
                    "and Step-Up Freeze without dropping active substation sessions."
                ),
            },
            {
                "title": "SFTP AV/CDR & NERC CIP-010 Hashing",
                "detail": (
                    "Scans and SHA-256 hashes every relay .cid/.scd setting transfer via "
                    "built-in CDR, ClamAV, or ICAP before touching substation assets."
                ),
            },
            {
                "title": "G&T Multi-Co-op Fleet Ops (/fleet)",
                "detail": (
                    "Monitors 10-50 member co-op deployments from one read-only glass pane, "
                    "keeping keys, sessions, and audit ledgers strictly isolated per cooperative."
                ),
            },
        ],
        "differentiators": [
            "Escape post-Feb 2026 PANW-CyberArk ($25B) ELA lock-in with 66% lower 5-yr TCO.",
            (
                "Right-click any substation HMI/RTAC on the Access Map to provision & prove "
                "6 live gates in 90s."
            ),
            (
                "100% MPL-2.0 open source (zero hidden proprietary code), CycloneDX SBOM, "
                "proactive AI updates & Eigenia OneWay data diode bundle."
            ),
        ],
        "tam_summary": SolutionTamSamSom(
            tam_usd="$62.4M ARR",
            sam_usd="$26.8M ARR",
            som_y3_usd="$2.1M ARR",
            som_y5_usd="$5.8M ARR",
            cagr="18.4% CAGR (2026-2031)",
            bottom_up_formula="2,950 US/EU distribution co-ops & munis + G&T federations x ACV",
            key_drivers=[
                "NERC CIP-003-9 & CIP-015 enforcement across low-impact substations",
                "DERMS / solar / BESS vendor telemetry expansion",
                "1-to-many G&T federation distribution slashing CAC 3-5x",
            ],
        ),
        "pricing_tiers": [
            SolutionPricingTier(
                name="Distribution Co-op Starter",
                setup_fee_usd="~$10,000 install & config",
                monthly_fee_usd="From $800 / month",
                scope=(
                    "Typical co-op (~20 employees · 10 vendors) · OT & ops apps"
                    " · $0 MPL-2.0 software"
                ),
                highlights=[
                    "Electric Co-op Sector Pack (focused UI, minimal attack surface) + 4-eyes JIT",
                    (
                        "Docker, 2× Pi 5 Rack HA (~$1K), Redundant Server ($7K+),"
                        " Your Cloud, or Dedicated Cloud"
                    ),
                    (
                        "Optional Eigenia OneWay outbound data diode + CycloneDX SBOM"
                        " + AI dependency updates"
                    ),
                ],
            ),
            SolutionPricingTier(
                name="Substation Edge Fleet",
                setup_fee_usd="$22,000 one-time",
                monthly_fee_usd="$1,950 / month",
                scope="Multi-substation airlock-edge + 2-node HA + Claroty/Nozomi sync",
                highlights=[
                    "Unlimited outbound airlock-edge substation connectors",
                    "SCIM 2.0 instant contractor kill-switch + FIPS 140-3",
                    "Automated NERC CIP-003/005/010/015 audit bundles",
                ],
            ),
            SolutionPricingTier(
                name="G&T Co-op Federation Tier",
                setup_fee_usd="$45,000 one-time",
                monthly_fee_usd="$5,500 / month",
                scope="Central Fleet Ops dashboard across 10-50 member co-ops",
                highlights=[
                    "Read-only G&T fleet telemetry + member-isolated ledgers",
                    "Signed SLSA air-gap release bundles + Helm chart",
                    "24/7 partner escalation & annual tabletop drills",
                ],
            ),
        ],
    },
    "critical-manufacturing": {
        "slug": "critical-manufacturing",
        "pack_id": "critical_manufacturing",
        "brand_name": "Eigenia Airlock Factory",
        "vertical_title": "Critical & Precision Manufacturing (Purdue L0-L4)",
        "buyer_persona": "VP Manufacturing IT/OT, Plant CISO & Controls Director",
        "tagline": (
            "Zero-trust OEM machine-builder remote access, Safety SIS read-only locks, "
            "and IEC 62443 / NIS2 compliance without stopping production lines."
        ),
        "accent_hex": "#c64405",
        "secondary_hex": "#0f766e",
        "headline_kpi": "100% Safety SIS Read-Only Lock · IEC 62443 SR 1.1/2.8/3.1 · Purdue L1-L4",
        "deck_filename": "Airlock-Factory-Pitch-Deck-v2.4.pptx",
        "problem_statement": (
            "Precision and process manufacturers let dozens of OEM machine builders into "
            "Studio 5000, TIA Portal, DeltaV DCS, and robotics cells over flat VPNs. "
            "One compromised contractor laptop or accidental PLC halt costs $50k-$500k per hour."
        ),
        "solution_pillars": [
            {
                "title": "Purdue Level-1 Safety SIS Lock",
                "detail": (
                    "Enforces proxy-level read-only blocking on GuardLogix and DeltaV Safety "
                    "Instrumented Systems while allowing diagnostic visibility."
                ),
            },
            {
                "title": "Passive Claroty, Dragos & Nozomi Onboarding",
                "detail": (
                    "Imports existing passive OT discovery inventories directly into PostgreSQL "
                    "ltree Purdue cells in 10 minutes with zero active network scanning."
                ),
            },
            {
                "title": "SFTP Firmware AV/CDR & Wire DB Proxy",
                "detail": (
                    "Blocks disguised executables inside PLC/HMI files and inspects native "
                    "PostgreSQL/MSSQL/AVEVA PI historian queries on the wire."
                ),
            },
            {
                "title": "SCIM 2.0 Instant OEM Offboarding",
                "detail": (
                    "When a vendor rotation ends in Entra ID or Okta, active tokens, JIT passes, "
                    "and live OEM sessions terminate within a second."
                ),
            },
        ],
        "differentiators": [
            "Eliminates shared OEM TeamViewer/AnyDesk and $600k-$1.46M legacy PAM ELAs.",
            (
                "Right-click any plant HMI/PLC cell to configure 4-eyes JIT & prove 6 live "
                "gates in 90s."
            ),
            (
                "100% MPL-2.0 open code (zero hidden code), CycloneDX SBOM, AI updates & "
                "Eigenia OneWay 24/7 outbound diode bundle."
            ),
        ],
        "tam_summary": SolutionTamSamSom(
            tam_usd="$185.0M ARR",
            sam_usd="$54.0M ARR",
            som_y3_usd="$3.4M ARR",
            som_y5_usd="$9.2M ARR",
            cagr="21.2% CAGR (2026-2031)",
            bottom_up_formula="14,500 regulated discrete & process plants (US + EU NIS2) x ACV",
            key_drivers=[
                "EU NIS2 & IEC 62443 supply-chain OEM access enforcement",
                "Elimination of OEM TeamViewer/VPN sprawl in Purdue L2/L3.5",
                "Cyber-insurance mandates requiring per-session video + MFA",
            ],
        ),
        "pricing_tiers": [
            SolutionPricingTier(
                name="Single Plant IDMZ",
                setup_fee_usd="~$12,000 install & config",
                monthly_fee_usd="From $800 / month",
                scope=(
                    "Typical plant (~30 employees · 10 vendors) · OT & ops apps"
                    " · $0 MPL-2.0 software"
                ),
                highlights=[
                    "Manufacturing Pack (Purdue L1-L4 + SIS read-only, minimal attack surface)",
                    (
                        "Docker, 2× Pi 5 Rack HA (~$1K), Redundant Server ($7K+),"
                        " Your Cloud, or Dedicated Cloud"
                    ),
                    (
                        "Optional Eigenia OneWay outbound data diode + CycloneDX SBOM"
                        " + AI dependency updates"
                    ),
                ],
            ),
            SolutionPricingTier(
                name="Multi-Cell Factory & Historian",
                setup_fee_usd="$25,000 one-time",
                monthly_fee_usd="$2,400 / month",
                scope="Airlock-edge cells + Claroty/Dragos/ServiceNow sync + Wire DB proxy",
                highlights=[
                    "Passive Claroty/Dragos/Nozomi inventory synchronization",
                    "Native PG/MSSQL + AVEVA PI read-only masked queries",
                    "SCIM 2.0 instant OEM kill-switch + Kubernetes Helm",
                ],
            ),
            SolutionPricingTier(
                name="Global Industrial Fleet",
                setup_fee_usd="$55,000 one-time",
                monthly_fee_usd="$6,800 / month",
                scope="Multi-plant regional Fleet dashboard with FIPS 140-3 & offline SLSA",
                highlights=[
                    "Federated plant oversight across 10-50 facilities",
                    "FIPS 140-3 crypto profile + Ed25519 signed bundles",
                    "Custom OEM workflow & SIEM streaming integration",
                ],
            ),
        ],
    },
    "water-utility": {
        "slug": "water-utility",
        "pack_id": "water_utility",
        "brand_name": "Eigenia Airlock Water",
        "vertical_title": "Municipal Water & Wastewater Treatment Utilities",
        "buyer_persona": "Water Utility Director, SCADA Superintendent & Municipal CISO",
        "tagline": (
            "Life-safety chemical dosing guardrails, cellular lift-station RTU access, "
            "and turnkey AWIA §1433 / EPA Sanitary Survey compliance."
        ),
        "accent_hex": "#0284c7",
        "secondary_hex": "#0f172a",
        "headline_kpi": "4-Eyes Chemical Dosing Gate · AWIA §1433 & EPA CYB-4 · Cellular Edge",
        "deck_filename": "Airlock-Water-Pitch-Deck-v2.4.pptx",
        "problem_statement": (
            "Water and wastewater districts face heightened nation-state targeting against "
            "chlorine and chemical dosing HMIs, remote cellular lift-station RTUs, and "
            "public-works budgets that cannot afford $150k/year incumbent enterprise PAM bloat."
        ),
        "solution_pillars": [
            {
                "title": "4-Eyes Chemical Dosing & Coil Guard",
                "detail": (
                    "Requires dual-operator approval on disinfection assets and blocks direct "
                    "Modbus coil writes or chlorine/fluoride setpoint tampering in real time."
                ),
            },
            {
                "title": "Remote Lift Station & Cellular RTU Edge",
                "detail": (
                    "Connects SCADAPack, Motorola ACE, and serial RTUs via outbound-only "
                    "airlock-edge tunnels and RFC 2217 serial-to-browser bridging."
                ),
            },
            {
                "title": "Read-Only LIMS & Water Quality SQL",
                "detail": (
                    "Brokers LIMS and PostgreSQL/MSSQL telemetry queries through native wire "
                    "inspection with sensitive column masking and immutable query hashes."
                ),
            },
            {
                "title": "Turnkey AWIA §1433 & EPA Evidence",
                "detail": (
                    "Exports signed replay, MFA, and ticket-linked evidence ready for AWIA "
                    "Risk & Resilience audits and EPA CYB-4 Sanitary Surveys."
                ),
            },
        ],
        "differentiators": [
            (
                "Public-utility open-source economics (~$6,000 install for ~10 staff & 5 vendors, "
                "support from $800/mo, $0 MPL-2.0 software)."
            ),
            (
                "Right-click any lift-station RTU or dosing HMI to model, provision & test "
                "all 6 live gates."
            ),
            (
                "100% MPL-2.0 open code, CycloneDX SBOM, AI updates & Eigenia OneWay "
                "unidirectional telemetry diode bundle."
            ),
        ],
        "tam_summary": SolutionTamSamSom(
            tam_usd="$58.2M ARR",
            sam_usd="$21.4M ARR",
            som_y3_usd="$1.8M ARR",
            som_y5_usd="$4.9M ARR",
            cagr="19.6% CAGR (2026-2031)",
            bottom_up_formula=(
                "4,900 mid-to-large municipal water/wastewater utilities (US+EU) x ACV"
            ),
            key_drivers=[
                "EPA Sanitary Survey CYB-4 & AWIA §1433 enforcement cycles",
                "High-profile municipal treatment HMI compromises & dosing tampering",
                "Regional water authorities & MSSPs managing multi-district clusters",
            ],
        ),
        "pricing_tiers": [
            SolutionPricingTier(
                name="Municipal Plant Core",
                setup_fee_usd="~$6,000 install & config",
                monthly_fee_usd="From $800 / month",
                scope=(
                    "Typical water utility (~10 employees · 5 vendors) · OT & ops apps"
                    " · $0 MPL-2.0 software"
                ),
                highlights=[
                    "Water Utility Sector Pack (focused UI, chemical dosing 4-eyes, minimal bloat)",
                    (
                        "Docker, 2× Pi 5 Rack HA (~$1K), Redundant Server ($7K+),"
                        " Your Cloud, or Dedicated Cloud"
                    ),
                    (
                        "Optional Eigenia OneWay outbound data diode + CycloneDX SBOM"
                        " + AI dependency updates"
                    ),
                ],
            ),
            SolutionPricingTier(
                name="Distributed Lift-Station Edge",
                setup_fee_usd="$19,500 one-time",
                monthly_fee_usd="$1,650 / month",
                scope="Plant SCADA + remote pump/tank airlock-edge + LIMS DB wire proxy",
                highlights=[
                    "Outbound TLS/443 lift-station edge tunnels (no open cellular IPs)",
                    "Read-only LIMS/SQL wire proxy + SFTP AV/CDR quarantine",
                    "Active AI Sentinel + SCIM 2.0 instant contractor revocation",
                ],
            ),
            SolutionPricingTier(
                name="Regional Water Authority / MSSP",
                setup_fee_usd="$40,000 one-time",
                monthly_fee_usd="$4,800 / month",
                scope="Unified Fleet dashboard managing 10-50 municipal districts",
                highlights=[
                    "Single-pane cross-district monitoring with sovereign tenant isolation",
                    "FIPS 140-3 crypto profile + signed offline release bundles",
                    "Local partner SLA + quarterly incident tabletop exercises",
                ],
            ),
        ],
    },
}

_WAVE_CAPABILITIES: tuple[str, ...] = (
    "v2.4.0 Kubernetes Helm Chart, Signed Ed25519 + SLSA Air-Gap Bundles & FIPS 140-3 Profile",
    "v2.4.0 Pluggable SFTP AV/CDR Hook (Built-in / ClamAV / ICAP) & Native PG/MSSQL Wire Proxy",
    "v2.4.0 G&T Co-op & MSSP Multi-Node Fleet Dashboard (/fleet)",
    "v2.3.0 Outbound-Only airlock-edge TLS/443 Connector (Zero Inbound Ports)",
    "v2.3.0 SCIM 2.0 Provisioning (Entra/Okta) & Sub-Second Offboarding Kill-Switch",
    "v2.3.0 Read-Only OT Importers (Claroty, Dragos, Nozomi, NetBox, ServiceNow, CSV/JSON)",
    "v2.2.1 Provider-Agnostic AI/Embeddings (Ollama, vLLM, OpenRouter, OpenAI, Anthropic, Gemini)",
)


def resolve_docs_root() -> Path:
    """Locate repository ``docs/`` root across local source checkouts or container mounts."""
    env_override = os.environ.get("AIRLOCK_DOCS_DIR", "").strip()
    candidates = [
        Path(env_override) if env_override else None,
        Path(__file__).resolve().parents[4] / "docs",
        Path.cwd() / "docs",
        Path.cwd().parent / "docs",
        Path("/app/docs"),
    ]
    for cand in candidates:
        if cand is not None and cand.exists():
            return cand
    return Path(__file__).resolve().parents[4] / "docs"


def _artifact_specs(slug: str, meta: dict[str, Any]) -> list[tuple[str, str, str, str, Path]]:
    docs_root = resolve_docs_root()
    kit_dir = docs_root / "launch-kits" / slug
    sheet_dir = docs_root / "product-sheet"
    return [
        (
            "pitch-deck.pptx",
            f"{meta['brand_name']} Executive Pitch Deck (PPTX)",
            "presentation",
            "pptx",
            kit_dir / meta["deck_filename"],
        ),
        (
            "slides.html",
            f"{meta['brand_name']} Interactive HTML5 Presentation",
            "slides",
            "html",
            kit_dir / "slides.html",
        ),
        (
            "market-opportunity.md",
            f"{meta['brand_name']} TAM/SAM/SOM Market Opportunity Analysis",
            "market_analysis",
            "md",
            kit_dir / "market-opportunity-analysis-2026.md",
        ),
        (
            "site.html",
            f"{meta['brand_name']} Standalone Launch Microsite",
            "microsite",
            "html",
            kit_dir / "site.html",
        ),
        (
            "product-spec.pdf",
            "Eigenia Airlock v2.6 Public Technical Specification (2-Page PDF)",
            "spec_sheet",
            "pdf",
            sheet_dir / "Eigenia-Airlock-Product-Spec-Sheet.pdf",
        ),
        (
            "brochure.pdf",
            "Eigenia Airlock v2.6 Product & Sales Brochure (4-Page PDF)",
            "brochure",
            "pdf",
            sheet_dir / "Eigenia-Airlock-Executive-One-Pager.pdf",
        ),
    ]


def _build_summary_fields(slug: str) -> SolutionSummaryOut:
    meta = SOLUTION_DEFINITIONS[slug]
    pack = load_sector_pack(meta["pack_id"])
    frameworks = list(dict.fromkeys(c.framework for c in pack.compliance_controls))
    return SolutionSummaryOut(
        slug=meta["slug"],
        pack_id=meta["pack_id"],
        brand_name=meta["brand_name"],
        vertical_title=meta["vertical_title"],
        buyer_persona=meta["buyer_persona"],
        tagline=meta["tagline"],
        accent_hex=meta["accent_hex"],
        secondary_hex=meta["secondary_hex"],
        version=__version__,
        asset_count=len(pack.assets),
        zone_count=len(pack.nodes),
        compliance_frameworks=frameworks,
        headline_kpi=meta["headline_kpi"],
        tam_summary=meta["tam_summary"],
    )


def list_solution_summaries() -> list[SolutionSummaryOut]:
    """Return summary cards for all 3 Airlock vertical business variations."""
    return [_build_summary_fields(slug) for slug in SOLUTION_DEFINITIONS]


def get_solution_detail(slug: str) -> SolutionDetailOut | None:
    """Return complete SectorPack-enriched solution specification and artifact manifest."""
    meta = SOLUTION_DEFINITIONS.get(slug)
    if meta is None:
        return None
    pack = load_sector_pack(meta["pack_id"])
    base = _build_summary_fields(slug)
    artifacts: list[SolutionArtifactOut] = []
    for key, title, kind, fmt, path in _artifact_specs(slug, meta):
        exists = path.is_file()
        size = path.stat().st_size if exists else 0
        artifacts.append(
            SolutionArtifactOut(
                key=key,
                title=title,
                kind=kind,
                format=fmt,
                download_path=f"/api/v1/solutions/{slug}/artifacts/{key}",
                available=exists,
                size_bytes=size,
            )
        )

    return SolutionDetailOut(
        **base.model_dump(),
        problem_statement=meta["problem_statement"],
        solution_pillars=meta["solution_pillars"],
        differentiators=meta["differentiators"],
        wave_capabilities=list(_WAVE_CAPABILITIES),
        pricing_tiers=meta["pricing_tiers"],
        pack_nodes=[n.model_dump() for n in pack.nodes],
        pack_assets=[a.model_dump() for a in pack.assets],
        compliance_controls=[c.model_dump() for c in pack.compliance_controls],
        sentinel_rules=[r.model_dump() for r in pack.extra_rules],
        protocol_gaps=[g.model_dump() for g in pack.protocol_gaps],
        artifacts=artifacts,
    )


def resolve_solution_artifact(slug: str, artifact_key: str) -> tuple[Path, str, str] | None:
    """Resolve strict allowlisted artifact ``(path, media_type, download_filename)``."""
    meta = SOLUTION_DEFINITIONS.get(slug)
    if meta is None:
        return None
    media_map = {
        "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "html": "text/html; charset=utf-8",
        "md": "text/markdown; charset=utf-8",
        "pdf": "application/pdf",
    }
    for key, _title, _kind, fmt, path in _artifact_specs(slug, meta):
        if key == artifact_key and path.is_file():
            return path, media_map.get(fmt, "application/octet-stream"), path.name
    return None
