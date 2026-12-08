"""Build per-variation PPTX pitch decks, 100vh HTML5 slides, and standalone microsites."""

from __future__ import annotations

import argparse
import html
import json
import sys
from pathlib import Path
from typing import Any

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.util import Inches, Pt

REPO_ROOT = Path(__file__).resolve().parents[1]
VIEWPORT_BASE_CSS_PATH = Path(
    "/Users/jim/.gemini/config/skills/frontend-slides/viewport-base.css"
)
if str(REPO_ROOT / "api" / "src") not in sys.path:
    sys.path.insert(0, str(REPO_ROOT / "api" / "src"))

from onepam.packs.loader import load_sector_pack  # noqa: E402
from onepam.solutions.catalog import SOLUTION_DEFINITIONS  # noqa: E402

THEMES: dict[str, dict[str, Any]] = {
    "electric-coop": {
        "short_brand": "Grid",
        "filename": "Airlock-Grid-Pitch-Deck-v2.4.pptx",
        "primary": "0F172A",
        "secondary": "1E3A8A",
        "accent": "E85A0C",
        "light": "DBEAFE",
        "bg": "F8FAFC",
        "web_bg": "#09111f",
        "web_surface": "#111c33",
        "web_text": "#f8fafc",
        "web_muted": "#94a3b8",
        "web_accent": "#e85a0c",
        "web_accent2": "#38bdf8",
        "google_fonts": "Bricolage+Grotesque:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700",
        "display_font": "'Bricolage Grotesque', sans-serif",
        "body_font": "'Plus Jakarta Sans', sans-serif",
        "chart_nums": (62.4, 26.8, 2.1, 5.8),
        "threat_points": [
            "NERC CIP-003-9 & CIP-015 scrutinize external relay & SCADA vendor sessions.",
            "Shared substation VPNs allow flat lateral movement across EMS & DERMS zones.",
            "Blind session timeouts can brick SEL relays or RTACs mid-firmware flash.",
            "Substation firewalls forbid inbound ports from corporate IT or vendor clouds.",
        ],
    },
    "critical-manufacturing": {
        "short_brand": "Factory",
        "filename": "Airlock-Factory-Pitch-Deck-v2.4.pptx",
        "primary": "18181B",
        "secondary": "0F766E",
        "accent": "C64405",
        "light": "CCFBF1",
        "bg": "FAF7F2",
        "web_bg": "#12100e",
        "web_surface": "#1c1915",
        "web_text": "#faf7f2",
        "web_muted": "#b8afa3",
        "web_accent": "#e85a0c",
        "web_accent2": "#14b8a6",
        "google_fonts": "Syne:wght@600;700;800&family=DM+Sans:wght@400;500;700&family=JetBrains+Mono:wght@500;700",
        "display_font": "'Syne', sans-serif",
        "body_font": "'DM Sans', sans-serif",
        "chart_nums": (185.0, 54.0, 3.4, 9.2),
        "threat_points": [
            "OEM machine builders use shared VPNs & unmanaged remote tools into Purdue L2 cells.",
            "Unplanned PLC or DeltaV line stoppages cost $50k-$500k per hour in lost output.",
            "EU NIS2 & IEC 62443 demand per-operator MFA, tamper-evident replays & SIS locks.",
            "Malware disguised in .acd/.l5x/.cid uploads bypasses flat file transfers.",
        ],
    },
    "water-utility": {
        "short_brand": "Water",
        "filename": "Airlock-Water-Pitch-Deck-v2.4.pptx",
        "primary": "0B1F33",
        "secondary": "0369A1",
        "accent": "0284C7",
        "light": "E0F2FE",
        "bg": "F0F9FF",
        "web_bg": "#061626",
        "web_surface": "#0c2238",
        "web_text": "#f0f9ff",
        "web_muted": "#93c5fd",
        "web_accent": "#0ea5e9",
        "web_accent2": "#f59e0b",
        "google_fonts": "Outfit:wght@600;700;800&family=Manrope:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700",
        "display_font": "'Outfit', sans-serif",
        "body_font": "'Manrope', sans-serif",
        "chart_nums": (58.2, 21.4, 1.8, 4.9),
        "threat_points": [
            "Exposed cellular lift-station RTUs and VTScada HMIs face active targeting.",
            "Public health risk: chlorine & chemical dosing HMIs demand strict 4-eyes approval.",
            "Municipal budgets cannot carry $150k/yr incumbent enterprise PAM appliances.",
            "AWIA §1433 & EPA CYB-4 Sanitary Surveys require verified vendor access logs.",
        ],
    },
}


def _rgb(hex6: str) -> RGBColor:
    return RGBColor.from_string(hex6)


def _add_slide_chrome(
    slide: Any,
    theme: dict[str, Any],
    eyebrow: str,
    title: str,
    page_num: int,
    total: int = 11,
) -> None:
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = _rgb(theme["bg"])

    top_bar = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(10), Inches(0.08)
    )
    top_bar.fill.solid()
    top_bar.fill.fore_color.rgb = _rgb(theme["accent"])
    top_bar.line.fill.background()

    eb = slide.shapes.add_textbox(Inches(0.5), Inches(0.22), Inches(8.5), Inches(0.25))
    eb_tf = eb.text_frame
    eb_tf.word_wrap = True
    p = eb_tf.paragraphs[0]
    p.text = eyebrow.upper()
    p.font.name = "Arial"
    p.font.size = Pt(9)
    p.font.bold = True
    p.font.color.rgb = _rgb(theme["accent"])

    tb = slide.shapes.add_textbox(Inches(0.5), Inches(0.45), Inches(9.0), Inches(0.55))
    tb_tf = tb.text_frame
    tb_tf.word_wrap = True
    tp = tb_tf.paragraphs[0]
    tp.text = title
    tp.font.name = "Arial"
    tp.font.size = Pt(22)
    tp.font.bold = True
    tp.font.color.rgb = _rgb(theme["primary"])

    pg = slide.shapes.add_textbox(Inches(8.6), Inches(5.2), Inches(1.0), Inches(0.28))
    pgp = pg.text_frame.paragraphs[0]
    pgp.text = f"{page_num} / {total}"
    pgp.alignment = PP_ALIGN.RIGHT
    pgp.font.name = "Arial"
    pgp.font.size = Pt(9)
    pgp.font.color.rgb = _rgb(theme["secondary"])

    ftr = slide.shapes.add_textbox(Inches(0.5), Inches(5.2), Inches(7.5), Inches(0.28))
    ftr_p = ftr.text_frame.paragraphs[0]
    ftr_p.text = "Eigenia Airlock v2.4 · Open-Core Apache-2.0 · info@eigenia.nl"
    ftr_p.font.name = "Arial"
    ftr_p.font.size = Pt(9)
    ftr_p.font.color.rgb = _rgb(theme["secondary"])


def build_pptx_deck(slug: str, out_dir: Path) -> Path:
    """Create an 11-slide widescreen PPTX pitch deck using python-pptx."""
    meta = SOLUTION_DEFINITIONS[slug]
    pack = load_sector_pack(meta["pack_id"])
    theme = THEMES[slug]

    pres = Presentation()
    pres.slide_width = Inches(10.0)
    pres.slide_height = Inches(5.625)
    blank = pres.slide_layouts[6]

    # Slide 1: Cover
    s1 = pres.slides.add_slide(blank)
    s1.background.fill.solid()
    s1.background.fill.fore_color.rgb = _rgb(theme["primary"])
    accent_strip = s1.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0), Inches(0), Inches(0.22), Inches(5.625)
    )
    accent_strip.fill.solid()
    accent_strip.fill.fore_color.rgb = _rgb(theme["accent"])
    accent_strip.line.fill.background()

    badge = s1.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.75), Inches(0.85), Inches(3.8), Inches(0.36)
    )
    badge.fill.solid()
    badge.fill.fore_color.rgb = _rgb(theme["accent"])
    badge.line.fill.background()
    bp = badge.text_frame.paragraphs[0]
    bp.text = f"EIGENIA AIRLOCK v2.4 · {theme['short_brand'].upper()}"
    bp.font.name = "Arial"
    bp.font.size = Pt(11)
    bp.font.bold = True
    bp.font.color.rgb = RGBColor(255, 255, 255)
    bp.alignment = PP_ALIGN.CENTER

    c_title = s1.shapes.add_textbox(Inches(0.75), Inches(1.45), Inches(8.6), Inches(1.25))
    c_title.text_frame.word_wrap = True
    cp = c_title.text_frame.paragraphs[0]
    cp.text = f"{meta['brand_name']}\n{meta['vertical_title']}"
    cp.font.name = "Arial"
    cp.font.size = Pt(30)
    cp.font.bold = True
    cp.font.color.rgb = RGBColor(255, 255, 255)

    c_sub = s1.shapes.add_textbox(Inches(0.75), Inches(2.85), Inches(8.4), Inches(1.0))
    c_sub.text_frame.word_wrap = True
    sp = c_sub.text_frame.paragraphs[0]
    sp.text = meta["tagline"]
    sp.font.name = "Arial"
    sp.font.size = Pt(15)
    sp.font.color.rgb = _rgb(theme["light"])

    c_ftr = s1.shapes.add_textbox(Inches(0.75), Inches(4.75), Inches(8.6), Inches(0.4))
    fp = c_ftr.text_frame.paragraphs[0]
    fp.text = f"Target Buyer: {meta['buyer_persona']}  |  {meta['headline_kpi']}"
    fp.font.name = "Arial"
    fp.font.size = Pt(10)
    fp.font.color.rgb = _rgb(theme["light"])

    # Slide 2: Executive Agenda / TOC Cards
    s2 = pres.slides.add_slide(blank)
    _add_slide_chrome(
        s2, theme, "Executive Briefing", "Inside This Pitch & Technical Validation", 2
    )
    toc_items = [
        ("01", "OT Problem & Stakes", meta["vertical_title"]),
        ("02", "Zero-Bricking Architecture", "Soft-Exit Guard + Outbound Edge"),
        ("03", "Pack Assets & Rules", f"{len(pack.assets)} pre-mapped targets & rules"),
        ("04", "Wave 1-3 Moat (v2.4)", "FIPS 140-3, AV/CDR, DB Wire & Fleet"),
        ("05", "Market Opportunity", f"{meta['tam_summary'].tam_usd} TAM · {meta['tam_summary'].sam_usd} SAM"),
        ("06", "Pricing & 90-Day Pilot", "$10k setup + $800/mo · Regional Partner"),
    ]
    for idx, (num, heading, sub) in enumerate(toc_items):
        col = idx % 3
        row = idx // 3
        x = 0.55 + col * 3.08
        y = 1.25 + row * 1.85
        card = s2.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(2.86), Inches(1.55)
        )
        card.fill.solid()
        card.fill.fore_color.rgb = RGBColor(255, 255, 255)
        card.line.color.rgb = _rgb(theme["light"])
        tf = card.text_frame
        tf.word_wrap = True
        p0 = tf.paragraphs[0]
        p0.text = num
        p0.font.name = "Arial"
        p0.font.size = Pt(16)
        p0.font.bold = True
        p0.font.color.rgb = _rgb(theme["accent"])
        p1 = tf.add_paragraph()
        p1.text = heading
        p1.font.name = "Arial"
        p1.font.size = Pt(13)
        p1.font.bold = True
        p1.font.color.rgb = _rgb(theme["primary"])
        p2 = tf.add_paragraph()
        p2.text = sub
        p2.font.name = "Arial"
        p2.font.size = Pt(10)
        p2.font.color.rgb = _rgb(theme["secondary"])

    # Slide 3: Threat & Operational Problem
    s3 = pres.slides.add_slide(blank)
    _add_slide_chrome(s3, theme, "Threat Reality", "Why Privileged OT Access Fails Audits Today", 3)
    left_box = s3.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.55), Inches(1.2), Inches(4.15), Inches(3.7)
    )
    left_box.fill.solid()
    left_box.fill.fore_color.rgb = _rgb(theme["primary"])
    left_box.line.fill.background()
    ltf = left_box.text_frame
    ltf.word_wrap = True
    lp0 = ltf.paragraphs[0]
    lp0.text = "Core Bottleneck"
    lp0.font.name = "Arial"
    lp0.font.size = Pt(14)
    lp0.font.bold = True
    lp0.font.color.rgb = _rgb(theme["accent"])
    lp1 = ltf.add_paragraph()
    lp1.text = "\n" + meta["problem_statement"]
    lp1.font.name = "Arial"
    lp1.font.size = Pt(13)
    lp1.font.color.rgb = RGBColor(255, 255, 255)

    for idx, pt_txt in enumerate(theme["threat_points"]):
        y = 1.2 + idx * 0.94
        row_box = s3.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(4.95), Inches(y), Inches(4.5), Inches(0.8)
        )
        row_box.fill.solid()
        row_box.fill.fore_color.rgb = RGBColor(255, 255, 255)
        row_box.line.color.rgb = _rgb(theme["accent"])
        rtf = row_box.text_frame
        rtf.word_wrap = True
        rp = rtf.paragraphs[0]
        rp.text = f"• {pt_txt}"
        rp.font.name = "Arial"
        rp.font.size = Pt(11)
        rp.font.color.rgb = _rgb(theme["primary"])

    # Slide 4: Why Legacy PAM Falls Short
    s4 = pres.slides.add_slide(blank)
    _add_slide_chrome(s4, theme, "Gap Analysis", "Enterprise PAM Was Built for Data Centers, Not OT", 4)
    gaps = [
        (
            "Hard Session Kills Risk Bricking",
            "Legacy vaults sever TCP links when timers expire; Airlock steps into Dual Warning "
            "& Step-Up Freeze so PLC/relay links remain intact.",
        ),
        (
            "Inbound Port & Appliance Tax",
            "Traditional jump hosts force firewall openings; airlock-edge dials outbound over TLS/443 "
            "from any segmented plant or substation.",
        ),
        (
            "Enterprise Seat Cost vs. Community Reality",
            "Incumbents charge $120k-$250k/yr + months of PS; Airlock deploys via regional partners "
            "from $10,000 setup + $800/mo.",
        ),
    ]
    for idx, (g_title, g_body) in enumerate(gaps):
        x = 0.55 + idx * 3.05
        box = s4.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(1.25), Inches(2.85), Inches(3.6)
        )
        box.fill.solid()
        box.fill.fore_color.rgb = RGBColor(255, 255, 255)
        box.line.color.rgb = _rgb(theme["secondary"])
        tf = box.text_frame
        tf.word_wrap = True
        p0 = tf.paragraphs[0]
        p0.text = f"0{idx + 1}"
        p0.font.name = "Arial"
        p0.font.size = Pt(20)
        p0.font.bold = True
        p0.font.color.rgb = _rgb(theme["accent"])
        p1 = tf.add_paragraph()
        p1.text = f"\n{g_title}"
        p1.font.name = "Arial"
        p1.font.size = Pt(13)
        p1.font.bold = True
        p1.font.color.rgb = _rgb(theme["primary"])
        p2 = tf.add_paragraph()
        p2.text = f"\n{g_body}"
        p2.font.name = "Arial"
        p2.font.size = Pt(11)
        p2.font.color.rgb = _rgb(theme["secondary"])

    # Slide 5: Solution Pillars (Vertical-Specific)
    s5 = pres.slides.add_slide(blank)
    _add_slide_chrome(
        s5, theme, "Solution Architecture", f"How {meta['brand_name']} Protects Every Asset", 5
    )
    for idx, pillar in enumerate(meta["solution_pillars"][:4]):
        col = idx % 2
        row = idx // 2
        x = 0.55 + col * 4.55
        y = 1.2 + row * 1.9
        card = s5.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(4.35), Inches(1.7)
        )
        card.fill.solid()
        card.fill.fore_color.rgb = RGBColor(255, 255, 255)
        card.line.color.rgb = _rgb(theme["accent"])
        tf = card.text_frame
        tf.word_wrap = True
        p0 = tf.paragraphs[0]
        p0.text = pillar["title"]
        p0.font.name = "Arial"
        p0.font.size = Pt(13)
        p0.font.bold = True
        p0.font.color.rgb = _rgb(theme["primary"])
        p1 = tf.add_paragraph()
        p1.text = f"\n{pillar['detail']}"
        p1.font.name = "Arial"
        p1.font.size = Pt(10.5)
        p1.font.color.rgb = _rgb(theme["secondary"])

    # Slide 6: Live Sector Pack Assets & Compliance Table
    s6 = pres.slides.add_slide(blank)
    _add_slide_chrome(
        s6,
        theme,
        "Backend-Verified Sector Pack",
        f"{pack.name}: Pre-Mapped Equipment & Controls",
        6,
    )
    rows_n = min(len(pack.assets), 6) + 1
    tbl_shape = s6.shapes.add_table(
        rows_n, 4, Inches(0.55), Inches(1.2), Inches(8.9), Inches(3.6)
    )
    tbl = tbl_shape.table
    headers = ("OT Asset / Target", "Zone", "Brokered Protocols", "Safety / Criticality")
    for ci, h_txt in enumerate(headers):
        cell = tbl.cell(0, ci)
        cell.fill.solid()
        cell.fill.fore_color.rgb = _rgb(theme["primary"])
        cp = cell.text_frame.paragraphs[0]
        cp.text = h_txt
        cp.font.name = "Arial"
        cp.font.size = Pt(10)
        cp.font.bold = True
        cp.font.color.rgb = RGBColor(255, 255, 255)
    for ri, asset in enumerate(pack.assets[:6], start=1):
        vals = (
            asset.name,
            asset.zone,
            ", ".join(asset.protocols[:3]),
            f"Crit {asset.criticality} · {'Read-Only SIS' if asset.read_only else 'OT Soft-Exit'}",
        )
        for ci, val in enumerate(vals):
            cell = tbl.cell(ri, ci)
            cp = cell.text_frame.paragraphs[0]
            cp.text = val
            cp.font.name = "Arial"
            cp.font.size = Pt(9.5)
            cp.font.color.rgb = _rgb(theme["primary"])

    # Slide 7: Wave 1-3 Capability Moat (v2.4)
    s7 = pres.slides.add_slide(blank)
    _add_slide_chrome(
        s7, theme, "v2.4 Enterprise & OT Moat", "What Ships Out of the Box in Wave 1–3", 7
    )
    moat_cols = [
        (
            "Wave 1 (v2.2.1)",
            "Provider-Agnostic AI & Hardened Core",
            "Ollama, vLLM, OpenRouter, OpenAI, Anthropic, Gemini & Azure AI endpoints; "
            "fail-closed storage; structured JSON logging.",
        ),
        (
            "Wave 2 (v2.3.0)",
            "OT Field Dominance",
            "Outbound-only airlock-edge TLS/443 tunnels, SCIM 2.0 instant kill-switch, and "
            "passive Claroty, Dragos, Nozomi & CMDB sync.",
        ),
        (
            "Wave 3 (v2.4.0)",
            "Procurement & Channel Scale",
            "Kubernetes Helm + signed air-gap bundles, FIPS 140-3 + KAT, SFTP AV/CDR, "
            "native PG/MSSQL wire proxy, and Fleet Ops.",
        ),
    ]
    for idx, (tag, m_title, m_desc) in enumerate(moat_cols):
        x = 0.55 + idx * 3.05
        card = s7.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(1.25), Inches(2.85), Inches(3.55)
        )
        card.fill.solid()
        card.fill.fore_color.rgb = RGBColor(255, 255, 255)
        card.line.color.rgb = _rgb(theme["accent"])
        tf = card.text_frame
        tf.word_wrap = True
        p0 = tf.paragraphs[0]
        p0.text = tag
        p0.font.name = "Arial"
        p0.font.size = Pt(11)
        p0.font.bold = True
        p0.font.color.rgb = _rgb(theme["accent"])
        p1 = tf.add_paragraph()
        p1.text = f"\n{m_title}"
        p1.font.name = "Arial"
        p1.font.size = Pt(14)
        p1.font.bold = True
        p1.font.color.rgb = _rgb(theme["primary"])
        p2 = tf.add_paragraph()
        p2.text = f"\n{m_desc}"
        p2.font.name = "Arial"
        p2.font.size = Pt(10.5)
        p2.font.color.rgb = _rgb(theme["secondary"])

    # Slide 8: Market Opportunity Chart (Native Column Chart + Key Drivers)
    s8 = pres.slides.add_slide(blank)
    _add_slide_chrome(
        s8,
        theme,
        "Market Opportunity",
        f"{meta['brand_name']}: TAM / SAM / SOM ($M ARR)",
        8,
    )
    chart_data = CategoryChartData()
    chart_data.categories = ["TAM", "SAM", "Year 3 SOM", "Year 5 SOM"]
    chart_data.add_series("ARR ($M)", theme["chart_nums"])
    chart_frame = s8.shapes.add_chart(
        XL_CHART_TYPE.COLUMN_CLUSTERED,
        Inches(0.55),
        Inches(1.25),
        Inches(5.2),
        Inches(3.65),
        chart_data,
    )
    chart = chart_frame.chart
    chart.has_legend = False
    series = chart.series[0]
    series.format.fill.solid()
    series.format.fill.fore_color.rgb = _rgb(theme["accent"])

    tam_box = s8.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE, Inches(5.95), Inches(1.25), Inches(3.5), Inches(3.65)
    )
    tam_box.fill.solid()
    tam_box.fill.fore_color.rgb = RGBColor(255, 255, 255)
    tam_box.line.color.rgb = _rgb(theme["primary"])
    ttf = tam_box.text_frame
    ttf.word_wrap = True
    tp0 = ttf.paragraphs[0]
    tp0.text = f"Growth: {meta['tam_summary'].cagr}"
    tp0.font.name = "Arial"
    tp0.font.size = Pt(14)
    tp0.font.bold = True
    tp0.font.color.rgb = _rgb(theme["accent"])
    tp1 = ttf.add_paragraph()
    tp1.text = f"\nSizing Formula:\n{meta['tam_summary'].bottom_up_formula}"
    tp1.font.name = "Arial"
    tp1.font.size = Pt(10.5)
    tp1.font.color.rgb = _rgb(theme["primary"])
    for drv in meta["tam_summary"].key_drivers:
        dp = ttf.add_paragraph()
        dp.text = f"\n• {drv}"
        dp.font.name = "Arial"
        dp.font.size = Pt(10)
        dp.font.color.rgb = _rgb(theme["secondary"])

    # Slide 9: Commercial Packaging & Partner Channel Economics
    s9 = pres.slides.add_slide(blank)
    _add_slide_chrome(
        s9, theme, "Business Model", "Partner-Delivered Packaging & Transparent Economics", 9
    )
    for idx, tier in enumerate(meta["pricing_tiers"]):
        x = 0.55 + idx * 3.05
        card = s9.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(1.25), Inches(2.85), Inches(3.65)
        )
        card.fill.solid()
        card.fill.fore_color.rgb = (
            _rgb(theme["primary"]) if idx == 1 else RGBColor(255, 255, 255)
        )
        card.line.color.rgb = _rgb(theme["accent"])
        tf = card.text_frame
        tf.word_wrap = True
        fg = RGBColor(255, 255, 255) if idx == 1 else _rgb(theme["primary"])
        p0 = tf.paragraphs[0]
        p0.text = tier.name
        p0.font.name = "Arial"
        p0.font.size = Pt(13)
        p0.font.bold = True
        p0.font.color.rgb = _rgb(theme["accent"]) if idx != 1 else RGBColor(255, 200, 150)
        p1 = tf.add_paragraph()
        p1.text = f"\n{tier.monthly_fee_usd}\n+ {tier.setup_fee_usd}"
        p1.font.name = "Arial"
        p1.font.size = Pt(14)
        p1.font.bold = True
        p1.font.color.rgb = fg
        p2 = tf.add_paragraph()
        p2.text = f"\n{tier.scope}"
        p2.font.name = "Arial"
        p2.font.size = Pt(9.5)
        p2.font.color.rgb = fg
        for hl in tier.highlights:
            hp = tf.add_paragraph()
            hp.text = f"\n✓ {hl}"
            hp.font.name = "Arial"
            hp.font.size = Pt(9.5)
            hp.font.color.rgb = fg

    # Slide 10: Competitive Advantage Table
    s10 = pres.slides.add_slide(blank)
    _add_slide_chrome(
        s10, theme, "Competitive Matrix", f"Why {meta['brand_name']} Wins in Field Trials", 10
    )
    comp_rows = [
        ("Capability", "Legacy IT PAM", "Cloud ZTNA", meta["brand_name"]),
        ("Zero Inbound Firewall Ports", "Jump VMs Required", "Yes", "Yes (airlock-edge)"),
        ("OT Soft-Exit (No Bricking)", "Hard Cut", "Hard Cut", "Dual Warn + Freeze"),
        ("SFTP AV/CDR & Wire DB Proxy", "Add-on / None", "Limited", "Built-in (v2.4)"),
        ("FIPS 140-3 & Signed Air-Gap", "Enterprise Extra", "SaaS Only", "Included (v2.4)"),
        ("Licensing & Sovereign Control", "Per-seat / Lock-in", "Vendor Cloud", "Apache-2.0 On-Prem"),
    ]
    ctbl_s = s10.shapes.add_table(
        len(comp_rows), 4, Inches(0.55), Inches(1.25), Inches(8.9), Inches(3.55)
    )
    ctbl = ctbl_s.table
    for r_i, row_vals in enumerate(comp_rows):
        for c_i, val in enumerate(row_vals):
            cell = ctbl.cell(r_i, c_i)
            if r_i == 0:
                cell.fill.solid()
                cell.fill.fore_color.rgb = _rgb(theme["primary"])
            elif c_i == 3:
                cell.fill.solid()
                cell.fill.fore_color.rgb = _rgb(theme["light"])
            p = cell.text_frame.paragraphs[0]
            p.text = val
            p.font.name = "Arial"
            p.font.size = Pt(10)
            p.font.bold = r_i == 0 or c_i == 3
            p.font.color.rgb = (
                RGBColor(255, 255, 255) if r_i == 0 else _rgb(theme["primary"])
            )

    # Slide 11: 90-Day Rollout & Next Steps CTA
    s11 = pres.slides.add_slide(blank)
    _add_slide_chrome(
        s11, theme, "Execution & CTA", "Deploy Your Pilot on Real OT Hardware in 30 Days", 11
    )
    steps = [
        ("Days 1-14", "Deploy & Sync", "Spin up single-tenant Helm/Docker node; ingest Claroty/Nozomi/CSV inventory in 10 minutes."),
        ("Days 15-45", "Broker & Harden", "Enable FIDO2 MFA, SCIM kill-switch, SFTP AV/CDR, and outbound airlock-edge tunnels."),
        ("Days 46-90", "Audit & Scale", "Generate signed compliance bundles and expand across facilities via Multi-Node Fleet."),
    ]
    for idx, (when, title_s, body_s) in enumerate(steps):
        x = 0.55 + idx * 3.05
        box = s11.shapes.add_shape(
            MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(1.25), Inches(2.85), Inches(2.35)
        )
        box.fill.solid()
        box.fill.fore_color.rgb = RGBColor(255, 255, 255)
        box.line.color.rgb = _rgb(theme["accent"])
        tf = box.text_frame
        tf.word_wrap = True
        p0 = tf.paragraphs[0]
        p0.text = when
        p0.font.name = "Arial"
        p0.font.size = Pt(11)
        p0.font.bold = True
        p0.font.color.rgb = _rgb(theme["accent"])
        p1 = tf.add_paragraph()
        p1.text = f"\n{title_s}"
        p1.font.name = "Arial"
        p1.font.size = Pt(14)
        p1.font.bold = True
        p1.font.color.rgb = _rgb(theme["primary"])
        p2 = tf.add_paragraph()
        p2.text = f"\n{body_s}"
        p2.font.name = "Arial"
        p2.font.size = Pt(10)
        p2.font.color.rgb = _rgb(theme["secondary"])

    cta_bar = s11.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.55), Inches(3.85), Inches(8.9), Inches(1.05)
    )
    cta_bar.fill.solid()
    cta_bar.fill.fore_color.rgb = _rgb(theme["accent"])
    cta_bar.line.fill.background()
    ctf = cta_bar.text_frame
    ctf.word_wrap = True
    cp0 = ctf.paragraphs[0]
    cp0.text = f"Launch {meta['brand_name']} · Live Demo & Architecture Review"
    cp0.font.name = "Arial"
    cp0.font.size = Pt(16)
    cp0.font.bold = True
    cp0.font.color.rgb = RGBColor(255, 255, 255)
    cp0.alignment = PP_ALIGN.CENTER
    cp1 = ctf.add_paragraph()
    cp1.text = "info@eigenia.nl  ·  www.eigenia.nl  ·  github.com/Planet9V/One_PAM"
    cp1.font.name = "Arial"
    cp1.font.size = Pt(12)
    cp1.font.color.rgb = RGBColor(255, 255, 255)
    cp1.alignment = PP_ALIGN.CENTER

    out_path = out_dir / theme["filename"]
    pres.save(str(out_path))
    return out_path


def build_html5_slides(slug: str, out_dir: Path, viewport_css: str) -> Path:
    """Create a zero-dependency, 100vh viewport-fitted HTML5 interactive presentation."""
    meta = SOLUTION_DEFINITIONS[slug]
    pack = load_sector_pack(meta["pack_id"])
    theme = THEMES[slug]
    tam = meta["tam_summary"]

    controls_cards = "".join(
        f"""
        <div class="glass-card">
          <div class="card-tag">{html.escape(c.framework)} · {html.escape(c.control_id)}</div>
          <h3>{html.escape(c.title)}</h3>
          <p class="mono-sm">Evidence: {html.escape(c.evidence_source)}</p>
        </div>
        """
        for c in pack.compliance_controls[:4]
    )

    pillar_cards = "".join(
        f"""
        <div class="glass-card">
          <div class="card-tag">0{i + 1} · CAPABILITY</div>
          <h3>{html.escape(p['title'])}</h3>
          <p>{html.escape(p['detail'])}</p>
        </div>
        """
        for i, p in enumerate(meta["solution_pillars"][:4])
    )

    asset_rows = "".join(
        f"<li><strong>{html.escape(a.name)}</strong> <span>({html.escape(a.zone)} · {', '.join(html.escape(x) for x in a.protocols[:2])})</span></li>"
        for a in pack.assets[:5]
    )

    pricing_cards = "".join(
        f"""
        <div class="glass-card {'highlight-card' if i == 1 else ''}">
          <div class="card-tag">{html.escape(t.setup_fee_usd)}</div>
          <h3>{html.escape(t.name)}</h3>
          <div class="big-num">{html.escape(t.monthly_fee_usd)}</div>
          <p>{html.escape(t.scope)}</p>
        </div>
        """
        for i, t in enumerate(meta["pricing_tiers"])
    )

    threat_items = "".join(f"<li>{html.escape(pt)}</li>" for pt in theme["threat_points"])

    slides_html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{html.escape(meta['brand_name'])} v2.4 — Interactive Pitch Presentation</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family={theme['google_fonts']}" />
  <style>
    {viewport_css}

    :root {{
      --bg-primary: {theme['web_bg']};
      --bg-surface: {theme['web_surface']};
      --text-primary: {theme['web_text']};
      --text-muted: {theme['web_muted']};
      --accent: {theme['web_accent']};
      --accent2: {theme['web_accent2']};
    }}

    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      background: var(--bg-primary);
      color: var(--text-primary);
      font-family: {theme['body_font']};
    }}
    h1, h2, h3 {{ font-family: {theme['display_font']}; }}
    .slide {{
      background:
        radial-gradient(circle at 85% 15%, color-mix(in srgb, var(--accent) 18%, transparent), transparent 45%),
        radial-gradient(circle at 12% 85%, color-mix(in srgb, var(--accent2) 14%, transparent), transparent 45%),
        var(--bg-primary);
      padding-right: clamp(2rem, 5vw, 4.5rem);
    }}
    .eyebrow {{
      font-family: 'JetBrains Mono', monospace;
      font-size: var(--small-size);
      letter-spacing: 0.16em;
      color: var(--accent);
      margin-bottom: clamp(0.4rem, 1vw, 0.8rem);
      text-transform: uppercase;
    }}
    .hero-title {{
      font-size: var(--title-size);
      line-height: 1.06;
      font-weight: 800;
      margin-bottom: clamp(0.6rem, 1.5vw, 1.2rem);
    }}
    h2 {{
      font-size: var(--h2-size);
      line-height: 1.15;
      margin-bottom: clamp(0.6rem, 1.5vw, 1.2rem);
    }}
    .lede {{
      font-size: clamp(0.9rem, 1.8vw, 1.35rem);
      color: var(--text-muted);
      max-width: 62ch;
      line-height: 1.45;
    }}
    .kpi-pill {{
      display: inline-block;
      margin-top: clamp(0.8rem, 2vw, 1.5rem);
      padding: 0.5rem 0.9rem;
      border: 1px solid var(--accent);
      background: color-mix(in srgb, var(--accent) 14%, var(--bg-surface));
      border-radius: 999px;
      font-family: 'JetBrains Mono', monospace;
      font-size: var(--small-size);
      max-width: fit-content;
    }}
    .cards-grid {{
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
      gap: clamp(0.6rem, 1.4vw, 1.1rem);
      max-height: min(68vh, 520px);
    }}
    .glass-card {{
      background: var(--bg-surface);
      border: 1px solid rgba(255,255,255,0.12);
      border-top: 3px solid var(--accent);
      border-radius: 10px;
      padding: clamp(0.75rem, 1.4vw, 1.2rem);
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
    }}
    .highlight-card {{
      border-top-color: var(--accent2);
      box-shadow: 0 0 0 1px var(--accent2);
    }}
    .glass-card h3 {{ font-size: clamp(0.95rem, 1.7vw, 1.25rem); }}
    .glass-card p {{ font-size: var(--small-size); color: var(--text-muted); line-height: 1.4; }}
    .card-tag {{
      font-family: 'JetBrains Mono', monospace;
      font-size: clamp(0.6rem, 0.95vw, 0.78rem);
      color: var(--accent2);
      letter-spacing: 0.08em;
    }}
    .big-num {{
      font-size: clamp(1.2rem, 2.4vw, 1.9rem);
      font-weight: 800;
      color: var(--accent);
    }}
    .mono-sm {{ font-family: 'JetBrains Mono', monospace; font-size: clamp(0.62rem, 0.9vw, 0.76rem); }}
    .bullet-list {{
      list-style: none;
      display: flex;
      flex-direction: column;
      max-width: 78ch;
    }}
    .bullet-list li {{
      padding: clamp(0.45rem, 0.9vh, 0.75rem) clamp(0.7rem, 1.2vw, 1rem);
      background: var(--bg-surface);
      border-left: 3px solid var(--accent);
      border-radius: 6px;
    }}
    .bullet-list li span {{ color: var(--text-muted); font-size: var(--small-size); }}
    .progress-bar {{
      position: fixed; top: 0; left: 0; height: 3px; background: var(--accent);
      z-index: 50; transition: width 0.25s ease;
    }}
    .nav-dots {{
      position: fixed; right: 1rem; top: 50%; transform: translateY(-50%);
      display: flex; flex-direction: column; gap: 0.5rem; z-index: 40;
    }}
    .nav-dot {{
      width: 10px; height: 10px; border-radius: 999px; border: 1px solid var(--text-muted);
      background: transparent; cursor: pointer;
    }}
    .nav-dot.active {{ background: var(--accent); border-color: var(--accent); transform: scale(1.25); }}
    .keyboard-hint {{
      position: fixed; bottom: 0.8rem; right: 1.2rem;
      font-family: 'JetBrains Mono', monospace; font-size: 0.7rem; color: var(--text-muted);
      z-index: 40;
    }}
    @keyframes fadeUp {{
      from {{ opacity: 0; transform: translateY(14px); }}
      to {{ opacity: 1; transform: translateY(0); }}
    }}
    .slide.in-view .reveal {{
      animation: fadeUp 0.55s ease both;
    }}
  </style>
</head>
<body>
  <div class="progress-bar" id="progressBar"></div>
  <nav class="nav-dots" id="navDots" aria-label="Slide navigation"></nav>
  <div class="keyboard-hint">↑ / ↓ / Space Navigate · E Edit Text</div>

  <section class="slide in-view">
    <div class="slide-content">
      <div class="eyebrow reveal">EIGENIA AIRLOCK v2.4 · {html.escape(meta['vertical_title'])}</div>
      <h1 class="hero-title reveal">{html.escape(meta['brand_name'])}</h1>
      <p class="lede reveal">{html.escape(meta['tagline'])}</p>
      <div class="kpi-pill reveal">{html.escape(meta['headline_kpi'])}</div>
    </div>
  </section>

  <section class="slide">
    <div class="slide-content">
      <div class="eyebrow reveal">01 · OPERATIONAL PROBLEM</div>
      <h2 class="reveal">Why Standing VPNs &amp; Hard Timeouts Fail</h2>
      <p class="lede reveal" style="margin-bottom: clamp(0.6rem, 1.5vw, 1.2rem);">{html.escape(meta['problem_statement'])}</p>
      <ul class="bullet-list reveal">{threat_items}</ul>
    </div>
  </section>

  <section class="slide">
    <div class="slide-content">
      <div class="eyebrow reveal">02 · ARCHITECTURE &amp; CONTROL PLANE</div>
      <h2 class="reveal">Purpose-Built Capabilities for {html.escape(theme['short_brand'])}</h2>
      <div class="cards-grid reveal">{pillar_cards}</div>
    </div>
  </section>

  <section class="slide">
    <div class="slide-content">
      <div class="eyebrow reveal">03 · BACKEND SECTOR PACK INVENTORY</div>
      <h2 class="reveal">{html.escape(pack.name)} ({len(pack.assets)} Core Targets)</h2>
      <ul class="bullet-list reveal">{asset_rows}</ul>
    </div>
  </section>

  <section class="slide">
    <div class="slide-content">
      <div class="eyebrow reveal">04 · REGULATORY PROOF &amp; COMPLIANCE</div>
      <h2 class="reveal">Cryptographic Audit Evidence Mapped Live</h2>
      <div class="cards-grid reveal">{controls_cards}</div>
    </div>
  </section>

  <section class="slide">
    <div class="slide-content">
      <div class="eyebrow reveal">05 · MARKET OPPORTUNITY (TAM / SAM / SOM)</div>
      <h2 class="reveal">{html.escape(tam.bottom_up_formula)}</h2>
      <div class="cards-grid reveal">
        <div class="glass-card"><div class="card-tag">BOTTOM-UP TAM</div><div class="big-num">{html.escape(tam.tam_usd)}</div><p>{html.escape(tam.cagr)}</p></div>
        <div class="glass-card"><div class="card-tag">FILTERED SAM</div><div class="big-num">{html.escape(tam.sam_usd)}</div><p>Regulated + Partner Reachable</p></div>
        <div class="glass-card highlight-card"><div class="card-tag">YEAR 3 → YEAR 5 SOM</div><div class="big-num">{html.escape(tam.som_y3_usd)} → {html.escape(tam.som_y5_usd)}</div><p>Driven by 1-to-many Fleet &amp; Partner rollout</p></div>
      </div>
    </div>
  </section>

  <section class="slide">
    <div class="slide-content">
      <div class="eyebrow reveal">06 · TRANSPARENT PACKAGING &amp; PARTNER CHANNEL</div>
      <h2 class="reveal">Predictable Pricing — Regional Partner Delivered</h2>
      <div class="cards-grid reveal">{pricing_cards}</div>
    </div>
  </section>

  <section class="slide">
    <div class="slide-content">
      <div class="eyebrow reveal">07 · LAUNCH YOUR PILOT</div>
      <h1 class="hero-title reveal">Zero Inbound Ports. Zero OT Bricking.</h1>
      <p class="lede reveal">Deploy {html.escape(meta['brand_name'])} on-premise via Kubernetes Helm, signed offline Air-Gap bundle, or Linux containers in under 1 hour.</p>
      <div class="kpi-pill reveal">info@eigenia.nl · www.eigenia.nl · github.com/Planet9V/One_PAM</div>
    </div>
  </section>

  <script>
    const slides = [...document.querySelectorAll(".slide")];
    const dotsWrap = document.getElementById("navDots");
    const bar = document.getElementById("progressBar");
    let currentIdx = 0;

    slides.forEach((_, idx) => {{
      const btn = document.createElement("button");
      btn.className = "nav-dot" + (idx === 0 ? " active" : "");
      btn.setAttribute("aria-label", "Slide " + (idx + 1));
      btn.onclick = () => slides[idx].scrollIntoView({{ behavior: "smooth" }});
      dotsWrap.appendChild(btn);
    }});

    const dots = [...dotsWrap.querySelectorAll(".nav-dot")];
    function syncUi(idx) {{
      currentIdx = idx;
      bar.style.width = (((idx + 1) / slides.length) * 100) + "%";
      dots.forEach((d, i) => d.classList.toggle("active", i === idx));
    }}

    const obs = new IntersectionObserver((entries) => {{
      entries.forEach((e) => {{
        if (e.isIntersecting) {{
          e.target.classList.add("in-view");
          syncUi(slides.indexOf(e.target));
        }}
      }});
    }}, {{ threshold: 0.6 }});
    slides.forEach((s) => obs.observe(s));

    window.addEventListener("keydown", (e) => {{
      if (["ArrowDown", "ArrowRight", "PageDown", " "].includes(e.key) && !document.body.isContentEditable) {{
        e.preventDefault();
        const next = Math.min(slides.length - 1, currentIdx + 1);
        slides[next].scrollIntoView({{ behavior: "smooth" }});
      }} else if (["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key) && !document.body.isContentEditable) {{
        e.preventDefault();
        const prev = Math.max(0, currentIdx - 1);
        slides[prev].scrollIntoView({{ behavior: "smooth" }});
      }} else if (e.key.toLowerCase() === "e" && e.target === document.body) {{
        const editable = document.body.contentEditable === "true";
        document.body.contentEditable = editable ? "false" : "true";
      }}
    }});
  </script>
</body>
</html>
"""
    out_path = out_dir / "slides.html"
    out_path.write_text(slides_html, encoding="utf-8")
    return out_path


def build_standalone_site(slug: str, out_dir: Path) -> Path:
    """Create a standalone, backend-synced professional business microsite (site.html)."""
    meta = SOLUTION_DEFINITIONS[slug]
    pack = load_sector_pack(meta["pack_id"])
    theme = THEMES[slug]
    tam = meta["tam_summary"]

    fallback_json = json.dumps(
        {
            "slug": slug,
            "brand_name": meta["brand_name"],
            "asset_count": len(pack.assets),
            "zone_count": len(pack.nodes),
            "version": "2.4.0",
        }
    )

    pillars_html = "".join(
        f"""
        <article class="card">
          <h3>{html.escape(p['title'])}</h3>
          <p>{html.escape(p['detail'])}</p>
        </article>
        """
        for p in meta["solution_pillars"]
    )
    assets_html = "".join(
        f"""
        <tr>
          <td><strong>{html.escape(a.name)}</strong></td>
          <td><code>{html.escape(a.zone)}</code></td>
          <td>{html.escape(', '.join(a.protocols))}</td>
          <td>{'Read-Only SIS Lock' if a.read_only else f'Criticality {a.criticality}'}</td>
        </tr>
        """
        for a in pack.assets
    )
    controls_html = "".join(
        f"""
        <div class="ctrl">
          <span class="badge">{html.escape(c.framework)} · {html.escape(c.control_id)}</span>
          <strong>{html.escape(c.title)}</strong>
          <small>{html.escape(c.evidence_source)}</small>
        </div>
        """
        for c in pack.compliance_controls
    )
    pricing_html = "".join(
        f"""
        <article class="card pricing">
          <span class="badge">{html.escape(t.setup_fee_usd)}</span>
          <h3>{html.escape(t.name)}</h3>
          <div class="price">{html.escape(t.monthly_fee_usd)}</div>
          <p class="muted">{html.escape(t.scope)}</p>
          <ul>{''.join(f'<li>{html.escape(h)}</li>' for h in t.highlights)}</ul>
        </article>
        """
        for t in meta["pricing_tiers"]
    )

    site_html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{html.escape(meta['brand_name'])} — {html.escape(meta['vertical_title'])}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family={theme['google_fonts']}" />
  <style>
    :root {{
      --bg: {theme['web_bg']};
      --surface: {theme['web_surface']};
      --text: {theme['web_text']};
      --muted: {theme['web_muted']};
      --accent: {theme['web_accent']};
      --accent2: {theme['web_accent2']};
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: {theme['body_font']};
      line-height: 1.55;
    }}
    h1, h2, h3 {{ font-family: {theme['display_font']}; line-height: 1.15; }}
    .wrap {{ max-width: 1120px; margin: 0 auto; padding: 0 24px; }}
    header.nav {{
      border-bottom: 1px solid rgba(255,255,255,0.12);
      padding: 16px 0;
      position: sticky; top: 0; background: color-mix(in srgb, var(--bg) 92%, transparent);
      backdrop-filter: blur(10px); z-index: 20;
    }}
    .nav-inner {{ display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; }}
    .brand {{ font-weight: 800; letter-spacing: 0.04em; color: var(--accent); }}
    .btn {{
      display: inline-flex; align-items: center; gap: 6px; padding: 9px 15px; border-radius: 8px;
      text-decoration: none; font-size: 13px; font-weight: 600; border: 1px solid rgba(255,255,255,0.2);
      color: var(--text); background: var(--surface); cursor: pointer;
    }}
    .btn.primary {{ background: var(--accent); border-color: var(--accent); color: #fff; }}
    section {{ padding: 48px 0; border-bottom: 1px solid rgba(255,255,255,0.08); }}
    .hero h1 {{ font-size: clamp(2rem, 4.4vw, 3.3rem); margin: 10px 0 14px; }}
    .eyebrow {{ font-family: 'JetBrains Mono', monospace; font-size: 12px; color: var(--accent2); letter-spacing: 0.14em; text-transform: uppercase; }}
    .kpi-grid, .grid-2, .grid-3 {{
      display: grid; gap: 18px; margin-top: 22px;
      grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
    }}
    .card {{
      background: var(--surface); border: 1px solid rgba(255,255,255,0.12);
      border-top: 3px solid var(--accent); border-radius: 10px; padding: 20px;
    }}
    .badge {{
      display: inline-block; font-family: 'JetBrains Mono', monospace; font-size: 11px;
      padding: 3px 8px; border-radius: 4px; background: rgba(255,255,255,0.08); color: var(--accent2);
    }}
    .price {{ font-size: 28px; font-weight: 800; margin: 10px 0 4px; color: var(--accent); }}
    .muted {{ color: var(--muted); font-size: 14px; }}
    table {{ width: 100%; border-collapse: collapse; margin-top: 18px; font-size: 14px; }}
    th, td {{ text-align: left; padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,0.1); }}
    th {{ font-family: 'JetBrains Mono', monospace; font-size: 11px; color: var(--accent2); text-transform: uppercase; }}
    .ctrl {{ background: var(--surface); padding: 14px; border-radius: 8px; border-left: 3px solid var(--accent2); display: flex; flex-direction: column; gap: 5px; }}
    form.lead-form {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; margin-top: 18px; }}
    input, textarea {{
      width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2);
      background: var(--bg); color: var(--text); font-family: inherit;
    }}
    footer {{ padding: 28px 0; font-size: 13px; color: var(--muted); }}
  </style>
</head>
<body>
  <header class="nav">
    <div class="wrap nav-inner">
      <div class="brand">{html.escape(meta['brand_name'])} · v2.4</div>
      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <a class="btn" href="./slides.html">Interactive HTML5 Deck</a>
        <a class="btn" href="./{html.escape(theme['filename'])}">Download PPTX Pitch</a>
        <a class="btn" href="../../product-sheet/Eigenia-Airlock-Executive-One-Pager.pdf">4-Page Brochure PDF</a>
        <a class="btn primary" href="#pilot">Book Pilot</a>
      </div>
    </div>
  </header>

  <section class="hero">
    <div class="wrap">
      <div class="eyebrow" id="liveBadge">{html.escape(meta['vertical_title'])} · LIVE BACKEND PACK: {html.escape(meta['pack_id'])}</div>
      <h1>{html.escape(meta['tagline'])}</h1>
      <p class="muted" style="max-width:70ch;">{html.escape(meta['problem_statement'])}</p>
      <div class="kpi-grid">
        <div class="card"><span class="badge">SECTOR PACK ASSETS</span><div class="price" id="kpiAssets">{len(pack.assets)} Targets</div><p class="muted">Across {len(pack.nodes)} ltree zones</p></div>
        <div class="card"><span class="badge">MARKET OPPORTUNITY</span><div class="price">{html.escape(tam.tam_usd)}</div><p class="muted">SAM {html.escape(tam.sam_usd)} · {html.escape(tam.cagr)}</p></div>
        <div class="card"><span class="badge">DEPLOYMENT</span><div class="price">$10k + $800/mo</div><p class="muted">Helm, Signed Air-Gap Bundle &amp; Edge</p></div>
      </div>
    </div>
  </section>

  <section>
    <div class="wrap">
      <div class="eyebrow">ARCHITECTURE</div>
      <h2>Why {html.escape(meta['brand_name'])} Outperforms Flat VPNs &amp; IT PAM</h2>
      <div class="grid-2">{pillars_html}</div>
    </div>
  </section>

  <section>
    <div class="wrap">
      <div class="eyebrow">LIVE SECTOR PACK BLUEPRINT</div>
      <h2>{html.escape(pack.name)} — Equipment &amp; Compliance Mapping</h2>
      <table>
        <thead><tr><th>Asset</th><th>ltree Zone</th><th>Brokered Protocols</th><th>Guardrail</th></tr></thead>
        <tbody>{assets_html}</tbody>
      </table>
      <div class="grid-2" style="margin-top:22px;">{controls_html}</div>
    </div>
  </section>

  <section>
    <div class="wrap">
      <div class="eyebrow">PACKAGING &amp; LAUNCH KIT ARTIFACTS</div>
      <h2>Partner-Delivered Tiers &amp; Downloads</h2>
      <div class="grid-3">{pricing_html}</div>
      <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:20px;">
        <a class="btn" href="./market-opportunity-analysis-2026.md">Market Opportunity Report (TAM/SAM/SOM)</a>
        <a class="btn" href="../../product-sheet/Eigenia-Airlock-Product-Spec-Sheet.pdf">Public Technical Spec Sheet (PDF)</a>
      </div>
    </div>
  </section>

  <section id="pilot">
    <div class="wrap">
      <div class="eyebrow">START EVALUATION</div>
      <h2>Request a 30-Day {html.escape(meta['brand_name'])} Pilot</h2>
      <form class="lead-form" id="leadForm">
        <input required name="organization" placeholder="Organization / Facility Name" />
        <input required name="contact_name" placeholder="Your Full Name" />
        <input required type="email" name="email" placeholder="Work Email" />
        <input name="role_title" value="{html.escape(meta['buyer_persona'])}" />
        <button class="btn primary" type="submit">Submit Pilot Request</button>
      </form>
      <p id="leadMsg" class="muted" style="margin-top:10px;"></p>
    </div>
  </section>

  <footer>
    <div class="wrap">Eigenia Airlock v2.4 · Open-Core Apache-2.0 · info@eigenia.nl · www.eigenia.nl</div>
  </footer>

  <script>
    const FALLBACK = {fallback_json};
    (async function hydrateFromBackend() {{
      try {{
        const res = await fetch("/api/backend/api/v1/solutions/{slug}");
        if (!res.ok) return;
        const data = await res.json();
        document.getElementById("kpiAssets").textContent = data.asset_count + " Targets";
        document.getElementById("liveBadge").textContent =
          data.vertical_title + " · BACKEND VERIFIED v" + data.version + " (" + data.pack_id + ")";
      }} catch (_) {{
        // Opened offline via file:// — embedded build snapshot remains visible.
      }}
    }})();

    document.getElementById("leadForm").addEventListener("submit", async (e) => {{
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      payload.site_count = 1;
      const msg = document.getElementById("leadMsg");
      try {{
        const res = await fetch("/api/backend/api/v1/solutions/{slug}/leads", {{
          method: "POST",
          headers: {{ "Content-Type": "application/json" }},
          body: JSON.stringify(payload),
        }});
        if (res.ok) {{
          const created = await res.json();
          msg.textContent = "Pilot request recorded cleanly (ID: " + created.id + ").";
          e.target.reset();
        }} else {{
          msg.textContent = "Backend returned HTTP " + res.status + " — email info@eigenia.nl directly.";
        }}
      }} catch (_) {{
        msg.textContent = "Offline preview mode — send this pilot request to info@eigenia.nl.";
      }}
    }});
  </script>
</body>
</html>
"""
    out_path = out_dir / "site.html"
    out_path.write_text(site_html, encoding="utf-8")
    return out_path


def main() -> int:
    parser = argparse.ArgumentParser(description="Build per-variation Airlock v2.4 launch kits.")
    parser.parse_args()
    viewport_css = VIEWPORT_BASE_CSS_PATH.read_text(encoding="utf-8")
    outputs: list[dict[str, str]] = []
    for slug in SOLUTION_DEFINITIONS:
        kit_dir = REPO_ROOT / "docs" / "launch-kits" / slug
        kit_dir.mkdir(parents=True, exist_ok=True)
        pptx_path = build_pptx_deck(slug, kit_dir)
        slides_path = build_html5_slides(slug, kit_dir, viewport_css)
        site_path = build_standalone_site(slug, kit_dir)
        outputs.append(
            {
                "slug": slug,
                "pptx": str(pptx_path),
                "slides": str(slides_path),
                "site": str(site_path),
            }
        )
    sys.stdout.write(json.dumps(outputs, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
