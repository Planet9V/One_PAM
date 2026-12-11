"""TDD tests for v2.4.0 business variation sites, launch kits, artifacts, and lead capture."""

from __future__ import annotations

import importlib.util
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.factory import create_app

REPO_ROOT = Path(__file__).resolve().parents[2]


def _make_settings() -> AirlockSettings:
    return AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        embed_base_url="",
        openbao_url="",
    )


def _admin_headers(settings: AirlockSettings) -> dict[str, str]:
    tok = issue_token(
        subject="admin",
        role="SystemAdmin",
        zones=["*"],
        master_key_b64=settings.master_key,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_solutions_catalog_artifacts_and_lead_capture() -> None:
    """Verify public solutions catalog, allowlisted artifact downloads, and lead auditing."""
    settings = _make_settings()
    app = create_app(settings=settings)
    admin_hdrs = _admin_headers(settings)

    with TestClient(app) as client:
        # 1. Public list endpoint returns all 3 business variations
        summary_resp = client.get("/api/v1/solutions")
        assert summary_resp.status_code == 200
        items = summary_resp.json()
        slugs = [it["slug"] for it in items]
        assert slugs == ["electric-coop", "critical-manufacturing", "water-utility"]

        # 2. Detail + all 6 allowlisted artifacts per variation
        artifact_keys = (
            "pitch-deck.pptx",
            "slides.html",
            "market-opportunity.md",
            "site.html",
            "product-spec.pdf",
            "brochure.pdf",
        )
        expected_starter = {
            "electric-coop": ("~$10,000 install & config", "20 employees · 10 vendors"),
            "critical-manufacturing": ("~$12,000 install & config", "30 employees · 10 vendors"),
            "water-utility": ("~$6,000 install & config", "10 employees · 5 vendors"),
        }
        for slug in slugs:
            det_resp = client.get(f"/api/v1/solutions/{slug}")
            assert det_resp.status_code == 200
            det = det_resp.json()
            assert det["version"] == "2.5.0"
            assert len(det["pack_assets"]) >= 4
            assert len(det["compliance_controls"]) >= 3
            assert all(a["available"] is True and a["size_bytes"] > 0 for a in det["artifacts"])
            tier0 = det["pricing_tiers"][0]
            exp_fee, exp_size = expected_starter[slug]
            assert tier0["setup_fee_usd"] == exp_fee
            assert tier0["monthly_fee_usd"] == "From $800 / month"
            assert exp_size in tier0["scope"]
            assert any("Eigenia OneWay" in d for d in det["differentiators"])
            assert any("MPL-2.0" in d for d in det["differentiators"])

            for key in artifact_keys:
                art_resp = client.get(f"/api/v1/solutions/{slug}/artifacts/{key}")
                assert art_resp.status_code == 200, f"Missing artifact {slug}/{key}"
                assert len(art_resp.content) > 500
                if key == "product-spec.pdf" or key == "brochure.pdf":
                    assert art_resp.content.startswith(b"%PDF")

            # Traversal / unknown artifact blocked cleanly
            assert client.get(f"/api/v1/solutions/{slug}/artifacts/secret.env").status_code == 404

        # 3. Public pilot lead submission + audited ledger + admin listing
        assert client.get("/api/v1/solutions/leads").status_code == 401
        lead_resp = client.post(
            "/api/v1/solutions/electric-coop/leads",
            json={
                "organization": "Midwest G&T Cooperative",
                "contact_name": "Dana Reyes",
                "email": "dreyes@midwestgt.org",
                "role_title": "Director of OT Security",
                "site_count": 14,
                "notes": "Testing airlock-edge + Fleet Ops",
            },
        )
        assert lead_resp.status_code == 201
        created = lead_resp.json()
        assert created["slug"] == "electric-coop"
        assert created["site_count"] == 14

        leads_list = client.get("/api/v1/solutions/leads", headers=admin_hdrs)
        assert leads_list.status_code == 200
        assert any(row["id"] == created["id"] for row in leads_list.json())

        audit_events = client.get("/api/v1/audits/events", headers=admin_hdrs).json()
        assert any(
            ev["action"] == "SOLUTION_DEMO_REQUESTED" and ev["target"] == "electric-coop"
            for ev in audit_events
        )


def test_v2_4_product_sheets_pptx_and_alembic_0014() -> None:
    """Verify v2.4 collateral files, valid 11-slide PPTX zip structures, and Alembic 0014."""
    spec_html = (
        REPO_ROOT / "docs" / "product-sheet" / "Eigenia-Airlock-Product-Spec-Sheet.html"
    ).read_text(encoding="utf-8")
    brochure_html = (
        REPO_ROOT / "docs" / "product-sheet" / "Eigenia-Airlock-Executive-One-Pager.html"
    ).read_text(encoding="utf-8")
    assert ("v2.4" in spec_html or "v2.6" in spec_html) and "v2.2" not in spec_html
    assert ("v2.4" in brochure_html or "v2.6" in brochure_html) and (
        "EIGENIA AIRLOCK v2.2" not in brochure_html.upper()
    )
    assert "apache-2.0" not in spec_html.lower()
    assert "apache-2.0" not in brochure_html.lower()
    assert "MPL-2.0" in spec_html
    assert "MPL-2.0" in brochure_html
    spec_pdf = REPO_ROOT / "docs" / "product-sheet" / "Eigenia-Airlock-Product-Spec-Sheet.pdf"
    brochure_pdf = REPO_ROOT / "docs" / "product-sheet" / "Eigenia-Airlock-Executive-One-Pager.pdf"
    assert spec_pdf.exists()
    assert brochure_pdf.exists()

    decks = {
        "electric-coop": "Airlock-Grid-Pitch-Deck-v2.4.pptx",
        "critical-manufacturing": "Airlock-Factory-Pitch-Deck-v2.4.pptx",
        "water-utility": "Airlock-Water-Pitch-Deck-v2.4.pptx",
    }
    for slug, pptx_name in decks.items():
        pptx_path = REPO_ROOT / "docs" / "launch-kits" / slug / pptx_name
        assert pptx_path.exists()
        with zipfile.ZipFile(pptx_path, "r") as zf:
            slide_entries = [
                n for n in zf.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml")
            ]
            assert len(slide_entries) == 11

    mig_path = REPO_ROOT / "api" / "alembic" / "versions" / "0014_v2_4_0_solution_leads.py"
    spec = importlib.util.spec_from_file_location("mig_0014", mig_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.revision == "0014_v2_4_0_solution_leads"
    assert mod.down_revision == "0013_v2_4_0_fleet_fips_db_proxy"
    assert "pam_solution_leads" in mig_path.read_text(encoding="utf-8")


def test_database_url_normalizes_postgres_schemes_to_asyncpg() -> None:
    """Standard postgres:// and postgresql:// URLs normalize to postgresql+asyncpg://."""
    pg_short = AirlockSettings(
        allowed_hosts=["localhost"],
        master_key=generate_master_key(),
        database_url="postgres://u:p@host:5432/db",
    )
    pg_std = AirlockSettings(
        allowed_hosts=["localhost"],
        master_key=generate_master_key(),
        database_url="postgresql://u:p@host:5432/db",
    )
    pg_async = AirlockSettings(
        allowed_hosts=["localhost"],
        master_key=generate_master_key(),
        database_url="postgresql+asyncpg://u:p@host:5432/db",
    )
    assert pg_short.database_url == "postgresql+asyncpg://u:p@host:5432/db"
    assert pg_std.database_url == "postgresql+asyncpg://u:p@host:5432/db"
    assert pg_async.database_url == "postgresql+asyncpg://u:p@host:5432/db"
