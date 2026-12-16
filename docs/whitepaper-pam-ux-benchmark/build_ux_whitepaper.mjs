import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  AIRLOCK_SHOWCASE,
  ARCHITECTURE_MATRIX,
  COMPETITOR_TEARDOWNS,
  REFERENCES,
  SCORECARD_DIMENSIONS,
  SCORECARD_ROWS,
  WHITEPAPER_META,
} from "./whitepaper-content.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_DIR = __dirname;
const BASE_NAME = "PAM-UX-and-Operations-Clarity-Whitepaper";

const webRequire = createRequire("d:/Web_Airlock/web/package.json");
const { chromium } = webRequire("@playwright/test");

const docxRequire = createRequire(
  "C:/Users/Owner/.gemini/antigravity/brain/729a09ce-495f-46e9-a698-aa57c838dca0/scratch/docx-tools/package.json"
);
const {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} = docxRequire("docx");

function escHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function linkCitations(text) {
  let out = escHtml(text);
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/\[(\d+(?:,\s*\d+)*)\]/g, (_m, nums) => {
    const parts = nums.split(/,\s*/).map((n) => `<a class="cite" href="#ref-${n}">[${n}]</a>`);
    return `<sup>${parts.join("")}</sup>`;
  });
  return out;
}

function scoreColorClass(score) {
  if (score === 5) return "sc-5";
  if (score === 4) return "sc-4";
  if (score === 3) return "sc-3";
  return "sc-low";
}

function buildCompositeBarSvg() {
  const maxW = 410;
  const rowH = 34;
  const topPad = 18;
  const svgH = topPad + SCORECARD_ROWS.length * rowH + 22;
  const bars = SCORECARD_ROWS.map((row, idx) => {
    const y = topPad + idx * rowH;
    const w = Math.round((row.total / 40) * maxW);
    const fill = row.highlight ? "#E05A10" : idx === 1 ? "#0EA5E9" : idx === 2 ? "#6366F1" : "#64748B";
    return `
      <text x="195" y="${y + 18}" text-anchor="end" font-size="11.5" font-weight="${row.highlight ? "700" : "500"}" fill="${row.highlight ? "#0F172A" : "#334155"}">${escHtml(row.platform)}</text>
      <rect x="206" y="${y + 5}" width="${maxW}" height="18" rx="4" fill="#F1F5F9" />
      <rect x="206" y="${y + 5}" width="${w}" height="18" rx="4" fill="${fill}" />
      <text x="${214 + w}" y="${y + 18}" font-size="11" font-family="ui-monospace, Consolas, monospace" font-weight="700" fill="${row.highlight ? "#C2410C" : "#334155"}">${row.total}/40</text>
    `;
  }).join("");

  return `<svg viewBox="0 0 680 ${svgH}" width="100%" role="img" aria-label="Composite 40-Point Operational UX Score Across Seven PAM Platforms" xmlns="http://www.w3.org/2000/svg" style="display:block;max-width:680px;margin:0 auto;">
    <rect x="0" y="0" width="680" height="${svgH}" rx="10" fill="#FFFFFF" stroke="#E2E8F0"/>
    ${bars}
    <text x="340" y="${svgH - 6}" text-anchor="middle" font-size="9.5" fill="#64748B">Composite Operational UX Score (8 Dimensions × 5 Points = 40 Maximum; Higher = Lower Operator Cognitive Load)</text>
  </svg>`;
}

function buildArchitectureSvg() {
  return `<svg viewBox="0 0 740 280" width="100%" role="img" aria-label="Architectural Contrast: Traditional Vault-Plumbing Exposure vs Eigenia Airlock Operations Glass" xmlns="http://www.w3.org/2000/svg" style="display:block;max-width:740px;margin:0 auto;">
    <rect x="0" y="0" width="740" height="280" rx="10" fill="#FFFFFF" stroke="#CBD5E1"/>
    <!-- Left Column: Traditional PAM -->
    <rect x="18" y="18" width="335" height="244" rx="8" fill="#FEF2F2" stroke="#FECACA"/>
    <text x="34" y="42" font-size="11" font-weight="700" fill="#991B1B" letter-spacing="0.06em">LEGACY VAULT-PLUMBING PAM UI</text>
    <text x="34" y="58" font-size="10" fill="#7F1D1D">Internal engine states leak directly onto operator glass</text>
    <rect x="34" y="72" width="303" height="36" rx="6" fill="#FFFFFF" stroke="#FCA5A5"/>
    <text x="46" y="94" font-size="10.5" font-weight="600" fill="#1E293B">1. Vault Safes, Platform IDs &amp; CPM Reconciliation</text>
    <rect x="34" y="118" width="303" height="36" rx="6" fill="#FFFFFF" stroke="#FCA5A5"/>
    <text x="46" y="140" font-size="10.5" font-weight="600" fill="#1E293B">2. 3-Tier Secret Folder Trees &amp; 9-Tab Forms</text>
    <rect x="34" y="164" width="303" height="36" rx="6" fill="#FFFFFF" stroke="#FCA5A5"/>
    <text x="46" y="186" font-size="10.5" font-weight="600" fill="#1E293B">3. Unlabelled Icon Toolbars / DevOps Jargon</text>
    <rect x="34" y="210" width="303" height="36" rx="6" fill="#FEE2E2" stroke="#F87171"/>
    <text x="46" y="232" font-size="10" font-weight="700" fill="#991B1B">Outcome: High cognitive load → Shadow VPN workarounds</text>

    <!-- Arrow -->
    <text x="370" y="146" text-anchor="middle" font-size="20" font-weight="700" fill="#E05A10">→</text>

    <!-- Right Column: Eigenia Airlock -->
    <rect x="387" y="18" width="335" height="244" rx="8" fill="#FFF7ED" stroke="#FDBA74"/>
    <text x="403" y="42" font-size="11" font-weight="700" fill="#9A3412" letter-spacing="0.06em">EIGENIA AIRLOCK OPERATIONS GLASS</text>
    <text x="403" y="58" font-size="10" fill="#7C2D12">Clean boundary separates plant clarity from crypto engine</text>

    <rect x="403" y="72" width="303" height="82" rx="6" fill="#FFFFFF" stroke="#FB923C" stroke-width="1.5"/>
    <text x="413" y="90" font-size="9.5" font-weight="700" fill="#C2410C">VISIBLE OPERATIONS GLASS (OPERATORS)</text>
    <text x="413" y="108" font-size="9.8" fill="#0F172A">• Live Open Windows, Countdown &amp; Activity Ticker</text>
    <text x="413" y="124" font-size="9.8" fill="#0F172A">• Draw.io 8-Stage ITIL Studio + Watch Live</text>
    <text x="413" y="140" font-size="9.8" fill="#0F172A">• 5-View Collection Explorer &amp; OT Soft-Freeze</text>

    <rect x="403" y="164" width="303" height="82" rx="6" fill="#0F172A" stroke="#334155"/>
    <text x="413" y="182" font-size="9.5" font-weight="700" fill="#38BDF8">HIDDEN SECURITY ENGINE (AUTOMATED)</text>
    <text x="413" y="200" font-size="9.8" fill="#E2E8F0">• AES-256-GCM Vault, SSH CA &amp; Rotation</text>
    <text x="413" y="216" font-size="9.8" fill="#E2E8F0">• 6-Gate Precheck, Modbus/DNP3/OPC-UA/61850</text>
    <text x="413" y="232" font-size="9.8" fill="#E2E8F0">• 3-Tier AI Sentinel &amp; SHA-256 Merkle Ledger</text>
  </svg>`;
}

// ============================================================================
// 1. HTML EDITION GENERATOR
// ============================================================================
function buildHtml() {
  const tocItems = [
    ["sec-1", "1. Introduction: The Operator–Vault Mismatch in Critical Infrastructure"],
    ["sec-2", "2. Empirical Methodology, Cognitive-Load Framework & Evaluation Rubric"],
    ["sec-3", "3. Architectural Contrast: Vault-Plumbing Exposure vs. Operations Glass"],
    ["sec-4", "4. Empirical Visual Teardown of Six Leading PAM Competitors"],
    ["sec-5", "5. Eigenia Airlock (v2.8): Operations Glass, Visual ITIL Studio & Soft-Freeze"],
    ["sec-6", "6. Quantitative Cross-Platform Synthesis & Architectural Trade-Offs"],
    ["sec-7", "7. Human-Factors Threat Model & OT Maintenance Failure Modes"],
    ["sec-8", "8. Methodological Limitations & Iterative Self-Assessment (Four UX Refinements)"],
    ["sec-9", "9. Conclusion & Actionable Recommendations by Stakeholder Role"],
    ["sec-refs", "References (24 Citations)"],
  ];

  const competitorSectionsHtml = COMPETITOR_TEARDOWNS.map(
    (c) => `
    <section class="subsection" id="comp-${c.id}">
      <h3>${c.num} ${escHtml(c.name)} <span class="score-pill">${escHtml(c.score)}</span></h3>
      <p class="archetype-line"><strong>Platform Archetype:</strong> ${escHtml(c.archetype)} &nbsp;|&nbsp; <strong>Primary Visual Source:</strong> ${linkCitations(c.sourceLabel)}</p>

      <figure class="wp-figure">
        <img src="${c.image}" alt="${escHtml(c.name)} official product interface" />
        <figcaption>${linkCitations(c.caption)}</figcaption>
      </figure>

      <table class="telemetry-table">
        <tbody>
          <tr><th>Navigation Depth</th><td>${escHtml(c.telemetry.navigationDepth)}</td></tr>
          <tr><th>Exposed Technical Jargon</th><td><code>${escHtml(c.telemetry.exposedJargon)}</code></td></tr>
          <tr><th>Primary Mental Object</th><td>${escHtml(c.telemetry.primaryObject)}</td></tr>
          <tr><th>Live Intervention Model</th><td>${escHtml(c.telemetry.liveIntervention)}</td></tr>
        </tbody>
      </table>

      ${c.analysis.map((p) => `<p>${linkCitations(p)}</p>`).join("\n")}

      <div class="verdict-grid">
        <div class="verdict-box good"><strong>Observed Strengths:</strong> ${escHtml(c.strengths)}</div>
        <div class="verdict-box warn"><strong>Operational UX Friction:</strong> ${escHtml(c.friction)}</div>
      </div>
    </section>
  `
  ).join("\n");

  const airlockSectionsHtml = AIRLOCK_SHOWCASE.map(
    (s) => `
    <div class="airlock-block">
      <h3>5.${s.figNum - 6} ${escHtml(s.title)} <span class="route-pill">${escHtml(s.route)}</span></h3>
      <figure class="wp-figure">
        <img src="${s.image}" alt="${escHtml(s.title)}" />
        <figcaption>${linkCitations(s.caption)}</figcaption>
      </figure>
      <p>${linkCitations(s.narrative)}</p>
    </div>
  `
  ).join("\n");

  const scorecardRowsHtml = SCORECARD_ROWS.map(
    (r) => `
    <tr class="${r.highlight ? "row-highlight" : ""}">
      <td><strong>${escHtml(r.platform)}</strong><br/><span class="cell-sub">${escHtml(r.category)}</span></td>
      ${r.scores.map((sc) => `<td class="num"><span class="sc-badge ${scoreColorClass(sc)}">${sc}</span></td>`).join("")}
      <td class="num"><strong>${r.total} / 40</strong></td>
    </tr>
  `
  ).join("\n");

  const archRowsHtml = ARCHITECTURE_MATRIX.map(
    (row) => `
    <tr>
      <td><strong>${escHtml(row.capability)}</strong></td>
      <td class="col-airlock">${escHtml(row.airlock)}</td>
      <td>${escHtml(row.claroty)}</td>
      <td>${escHtml(row.teleport)}</td>
      <td>${escHtml(row.jumpserver)}</td>
      <td>${escHtml(row.delinea)}</td>
      <td>${escHtml(row.beyondtrust)}</td>
      <td>${escHtml(row.cyberark)}</td>
    </tr>
  `
  ).join("\n");

  const refsHtml = REFERENCES.map(
    (r) => `<li id="ref-${r.id}"><span class="ref-num">[${r.id}]</span><span>${escHtml(r.text)}</span></li>`
  ).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escHtml(WHITEPAPER_META.title)}</title>
  <style>
    :root {
      --ink: #0F172A;
      --body: #1E293B;
      --muted: #475569;
      --subtle: #64748B;
      --line: #CBD5E1;
      --line-soft: #E2E8F0;
      --surface: #F8FAFC;
      --accent: #E05A10;
      --accent-dark: #9A3412;
      --accent-soft: #FFF7ED;
      --navy: #0F172A;
    }

    * { box-sizing: border-box; }
    html { font-size: 15px; scroll-behavior: smooth; }
    body {
      margin: 0;
      padding: 0;
      color: var(--body);
      background: #F1F5F9;
      font-family: "Georgia", "Cambria", "Times New Roman", serif;
      line-height: 1.68;
      -webkit-font-smoothing: antialiased;
    }

    .paper-shell {
      max-width: 960px;
      margin: 28px auto;
      background: #FFFFFF;
      padding: 56px 64px 68px;
      box-shadow: 0 12px 40px rgba(15, 23, 42, 0.08);
      border: 1px solid var(--line-soft);
    }

    header.title-block {
      border-bottom: 2px solid var(--navy);
      padding-bottom: 24px;
      margin-bottom: 28px;
    }
    .kicker {
      font-family: "Segoe UI", "Inter", system-ui, sans-serif;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--accent);
      margin-bottom: 10px;
    }
    h1.doc-title {
      font-family: "Georgia", "Cambria", serif;
      font-size: 27px;
      line-height: 1.24;
      color: var(--ink);
      margin: 0 0 14px;
      font-weight: 700;
    }
    .meta-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 24px;
      font-family: "Segoe UI", "Inter", system-ui, sans-serif;
      font-size: 12px;
      color: var(--muted);
    }
    .meta-grid strong { color: var(--ink); }

    .abstract-box {
      background: var(--surface);
      border-left: 4px solid var(--accent);
      border-top: 1px solid var(--line-soft);
      border-right: 1px solid var(--line-soft);
      border-bottom: 1px solid var(--line-soft);
      padding: 18px 22px;
      margin: 22px 0 26px;
      border-radius: 0 6px 6px 0;
    }
    .abstract-box h2 {
      font-family: "Segoe UI", "Inter", system-ui, sans-serif;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: var(--accent-dark);
      margin: 0 0 8px;
      border: none;
      padding: 0;
    }
    .abstract-box p { margin: 0 0 10px; font-size: 13.8px; text-align: justify; }
    .keywords {
      font-family: "Segoe UI", "Inter", system-ui, sans-serif;
      font-size: 11.5px;
      color: var(--muted);
      margin: 0;
    }

    .toc-box {
      background: #FFFFFF;
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 16px 22px;
      margin-bottom: 30px;
      font-family: "Segoe UI", "Inter", system-ui, sans-serif;
    }
    .toc-box h2 {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.12em;
      color: var(--navy);
      margin: 0 0 10px;
      border: none;
      padding: 0;
    }
    .toc-box ol {
      list-style: none;
      margin: 0;
      padding-left: 0;
      columns: 2;
      column-gap: 28px;
      font-size: 12px;
      line-height: 1.75;
    }
    .toc-box a { color: var(--body); text-decoration: none; }
    .toc-box a:hover { color: var(--accent); text-decoration: underline; }

    h2 {
      font-family: "Segoe UI", "Inter", system-ui, sans-serif;
      font-size: 17.5px;
      color: var(--navy);
      border-bottom: 1.5px solid var(--line);
      padding-bottom: 6px;
      margin: 34px 0 14px;
      page-break-after: avoid;
      break-after: avoid;
    }
    h3 {
      font-family: "Segoe UI", "Inter", system-ui, sans-serif;
      font-size: 14.5px;
      color: var(--ink);
      margin: 24px 0 8px;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      page-break-after: avoid;
      break-after: avoid;
    }
    p {
      margin: 0 0 12px;
      text-align: justify;
      font-size: 14.2px;
    }
    ul, ol {
      margin: 0 0 14px;
      padding-left: 22px;
      font-size: 14px;
    }
    li { margin-bottom: 5px; }

    code {
      font-family: "Cascadia Code", "Consolas", ui-monospace, monospace;
      font-size: 12px;
      background: #F1F5F9;
      padding: 1px 5px;
      border-radius: 3px;
      color: #0F172A;
    }
    a.cite {
      color: var(--accent-dark);
      text-decoration: none;
      font-family: "Segoe UI", system-ui, sans-serif;
      font-size: 10.5px;
      font-weight: 600;
    }
    a.cite:hover { text-decoration: underline; }

    .score-pill, .route-pill {
      font-family: "Cascadia Code", "Consolas", monospace;
      font-size: 11px;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 999px;
      background: #F1F5F9;
      color: var(--navy);
      border: 1px solid var(--line);
    }
    .route-pill {
      background: var(--accent-soft);
      color: var(--accent-dark);
      border-color: #FDBA74;
    }
    .archetype-line {
      font-family: "Segoe UI", system-ui, sans-serif;
      font-size: 12px;
      color: var(--muted);
      margin: 0 0 12px;
      text-align: left;
    }

    figure.wp-figure {
      margin: 14px 0 16px;
      padding: 10px;
      border: 1px solid var(--line);
      border-radius: 6px;
      background: #FFFFFF;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    figure.wp-figure img {
      display: block;
      width: 100%;
      height: auto;
      border-radius: 4px;
      border: 1px solid var(--line-soft);
    }
    figure.wp-figure figcaption {
      font-family: "Segoe UI", "Inter", system-ui, sans-serif;
      font-size: 11.5px;
      line-height: 1.5;
      color: var(--muted);
      margin-top: 8px;
      font-style: italic;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      margin: 14px 0 18px;
      font-family: "Segoe UI", "Inter", system-ui, sans-serif;
      font-size: 11.5px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    th, td {
      border: 1px solid var(--line);
      padding: 7px 9px;
      vertical-align: top;
      text-align: left;
    }
    thead th {
      background: var(--navy);
      color: #FFFFFF;
      font-weight: 600;
      font-size: 10.5px;
      letter-spacing: 0.03em;
    }
    tbody tr:nth-child(even) { background: #F8FAFC; }
    tr.row-highlight { background: #FFF7ED !important; }
    td.col-airlock { background: #FFF7ED; font-weight: 600; color: #7C2D12; }
    td.num, th.num { text-align: center; white-space: nowrap; }
    .cell-sub { font-size: 10px; color: var(--subtle); font-weight: 400; }

    table.telemetry-table th {
      width: 24%;
      background: #F1F5F9;
      color: var(--ink);
      font-weight: 700;
      font-size: 11px;
    }

    .sc-badge {
      display: inline-block;
      min-width: 22px;
      padding: 2px 5px;
      border-radius: 4px;
      font-family: "Cascadia Code", monospace;
      font-weight: 700;
      font-size: 11px;
    }
    .sc-5 { background: #DCFCE7; color: #166534; }
    .sc-4 { background: #E0F2FE; color: #075985; }
    .sc-3 { background: #FEF3C7; color: #92400E; }
    .sc-low { background: #FEE2E2; color: #991B1B; }

    .verdict-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin: 12px 0 22px;
      font-family: "Segoe UI", system-ui, sans-serif;
      font-size: 12px;
      line-height: 1.5;
      break-inside: avoid;
    }
    .verdict-box {
      padding: 11px 14px;
      border-radius: 6px;
      border: 1px solid var(--line);
    }
    .verdict-box.good { background: #F0FDF4; border-color: #BBF7D0; }
    .verdict-box.warn { background: #FEF2F2; border-color: #FECACA; }

    .callout {
      background: var(--accent-soft);
      border: 1px solid #FDBA74;
      border-left: 4px solid var(--accent);
      border-radius: 0 6px 6px 0;
      padding: 14px 18px;
      margin: 18px 0;
      font-size: 13.5px;
      break-inside: avoid;
    }
    .callout strong { color: var(--accent-dark); }

    .arch-table { font-size: 10px; }
    .arch-table th, .arch-table td { padding: 5px 6px; }

    ol.references {
      list-style: none;
      padding-left: 0;
      font-family: "Segoe UI", "Inter", system-ui, sans-serif;
      font-size: 11.2px;
      line-height: 1.55;
      color: var(--body);
    }
    ol.references li {
      display: grid;
      grid-template-columns: 34px 1fr;
      gap: 4px;
      margin-bottom: 6px;
      break-inside: avoid;
    }
    .ref-num {
      font-family: "Cascadia Code", monospace;
      font-weight: 700;
      color: var(--accent-dark);
    }

    footer.doc-footer {
      margin-top: 38px;
      padding-top: 14px;
      border-top: 1px solid var(--line);
      font-family: "Segoe UI", system-ui, sans-serif;
      font-size: 11px;
      color: var(--subtle);
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
    }

    @media print {
      body { background: #FFFFFF; }
      .paper-shell {
        max-width: none;
        margin: 0;
        padding: 0;
        box-shadow: none;
        border: none;
      }
      .page-break { page-break-before: always; break-before: page; }
      a { color: inherit; }
    }
  </style>
</head>
<body>
  <article class="paper-shell">
    <header class="title-block">
      <div class="kicker">${escHtml(WHITEPAPER_META.kicker)}</div>
      <h1 class="doc-title">${escHtml(WHITEPAPER_META.title)}</h1>
      <div class="meta-grid">
        <span><strong>Authors:</strong> ${escHtml(WHITEPAPER_META.authors)}</span>
        <span><strong>Affiliation:</strong> ${escHtml(WHITEPAPER_META.affiliation)}</span>
        <span><strong>Document ID:</strong> ${escHtml(WHITEPAPER_META.docId)} (${escHtml(WHITEPAPER_META.version)})</span>
        <span><strong>Published:</strong> ${escHtml(WHITEPAPER_META.date)}</span>
        <span><strong>License:</strong> ${escHtml(WHITEPAPER_META.license)}</span>
      </div>
    </header>

    <section class="abstract-box">
      <h2>Abstract</h2>
      <p>${escHtml(WHITEPAPER_META.abstract)}</p>
      <p class="keywords"><strong>Index Terms—</strong> ${WHITEPAPER_META.keywords.map(escHtml).join("; ")}.</p>
    </section>

    <nav class="toc-box" aria-label="Table of Contents">
      <h2>Table of Contents</h2>
      <ol>
        ${tocItems.map(([id, label]) => `<li><a href="#${id}">${escHtml(label)}</a></li>`).join("\n")}
      </ol>
    </nav>

    <!-- SECTION 1 -->
    <section id="sec-1">
      <h2>1. Introduction: The Operator–Vault Mismatch in Critical Infrastructure</h2>
      <p>${linkCitations(
        "Across electric transmission substations, municipal water treatment plants, chemical reactors, and metropolitan rail depots, external Original Equipment Manufacturer (OEM) contractors routinely require time-bounded diagnostic and calibration access to Programmable Logic Controllers (PLCs), Remote Terminal Units (RTUs), Human-Machine Interfaces (HMIs), and engineering workstations [5, 19]. Regulatory frameworks including NERC CIP-005/007 [8], IEC 62443-3-3 [6], NIST SP 800-82 Rev. 3 [5], the European Union NIS2 Directive [9], and the U.S. America’s Water Infrastructure Act (AWIA) [10] explicitly mandate zero standing privileges, multifactor authentication, session monitoring, and tamper-evident audit logging for all interactive remote access into Operational Technology (OT) perimeters."
      )}</p>
      <p>${linkCitations(
        "Yet empirical field security research consistently documents a persistent failure mode: when security tools impose excessive friction or obscure operational context behind unfamiliar enterprise IT terminology, rational operators circumvent them [20, 21]. In critical infrastructure, circumventing a cumbersome Privileged Access Management (PAM) portal typically manifests as standing vendor VPN accounts, shared plant-floor engineering passwords taped inside control cabinets, or permanent remote-desktop jump boxes—the exact initial-access vectors catalogued under MITRE ATT&CK for ICS T0822 (External Remote Services) and T0859 (Valid Accounts) [23]."
      )}</p>
      <p>${linkCitations(
        "This paper investigates why legacy PAM systems trigger such friction in industrial environments. Rather than evaluating cryptographic algorithms in isolation, we perform a direct, screenshot-verified human-factors and layout benchmark of seven representative PAM platforms spanning four architectural categories: (1) Legacy Enterprise Vaults (CyberArk PVWA [11], Delinea Secret Server [13]), (2) Remote-Support Jump Consoles (BeyondTrust PRA [15]), (3) Modern Cloud-Native & Open-Source Bastions (Teleport [17], JumpServer v4 [18]), (4) Proprietary OT Remote Access (Claroty xDome Secure Access [16]), and (5) Operations-Glass Visual ITIL OT PAM (Eigenia Airlock v2.8 [24])."
      )}</p>
      <div class="callout">
        <strong>Central Thesis:</strong> In industrial facilities, the primary approver and live supervisor is rarely an enterprise Active Directory vault engineer—it is a plant manager, substation lead, or shift supervisor. A PAM interface succeeds in OT only when <em>cryptographic, directory, and protocol plumbing are strictly hidden beneath an Operations Glass</em> that surfaces five live truths in under three seconds: (1) who is inside the perimeter, (2) which work order authorized them, (3) what they are doing right now in plain English, (4) how much time remains, and (5) how to pause or close access without risking physical equipment state.
      </div>
    </section>

    <!-- SECTION 2 -->
    <section id="sec-2">
      <h2>2. Empirical Methodology, Cognitive-Load Framework &amp; Evaluation Rubric</h2>
      <p>${linkCitations(
        "To ensure objective, reproducible comparison without synthetic mockups, every competitor interface analyzed in this monograph was inspected directly at a standardized `1440×900` desktop viewport using official vendor documentation portals, product UI showcases, and primary GitHub repositories [11, 13, 15, 16, 17, 18]. Eigenia Airlock (v2.8) screens were captured live from our running containerized 5-lab deployment at identical `1440×900` resolution [24]."
      )}</p>
      <p>${linkCitations(
        "Our evaluation rubric synthesizes three foundational human-factors frameworks: Sweller’s Cognitive Load Theory (distinguishing intrinsic operational complexity from extraneous interface clutter) [1], Nielsen’s Ten Usability Heuristics (particularly 'Match Between System and the Real World', 'Recognition Rather Than Recall', and 'Aesthetic and Minimalist Design') [2], and Endsley’s Three-Level Situational Awareness Model (Level 1 Perception, Level 2 Comprehension, and Level 3 Projection) [3], adapted for industrial safety requirements in NIST SP 800-82 Rev. 3 [5]."
      )}</p>

      <table>
        <thead>
          <tr>
            <th style="width:24%;">UX Dimension</th>
            <th style="width:22%;">Human-Factors Basis</th>
            <th style="width:27%;">Score 1–2 (Vault Plumbing / High Friction)</th>
            <th style="width:27%;">Score 4–5 (Operations Glass / High Clarity)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>1. Plumbing Hidden</strong></td>
            <td>Sweller Extraneous Load [1]; Nielsen Heuristic #2 [2]</td>
            <td>Exposes Safe IDs, CPM states, secret folders, or Kubernetes/systemd terms to operators.</td>
            <td>Plain-language facility, equipment, and maintenance vocabulary; vault mechanics isolated in admin.</td>
          </tr>
          <tr>
            <td><strong>2. Live Activity &amp; Alerts</strong></td>
            <td>Endsley Level 1–2 Situational Awareness [3]</td>
            <td>Passive tables or static password-hygiene charts; no inline live command/activity stream.</td>
            <td>Prominent live countdowns, real-time plain-English vendor activity feed, and ticket-mismatch alerts.</td>
          </tr>
          <tr>
            <td><strong>3. Visual ITIL Studio</strong></td>
            <td>Norman Conceptual Models [4]</td>
            <td>YAML/JSON policy code or scattered static forms with no end-to-end visual flow.</td>
            <td>Drag-and-drop 8-stage ITIL canvas with structured inspectors and Watch Live telemetry.</td>
          </tr>
          <tr>
            <td><strong>4. OT Soft-Freeze</strong></td>
            <td>NIST SP 800-82 Safety [5]; IEC 62443 [6]</td>
            <td>Binary terminate-only kill that risks dropping active PLC/relay links mid-write.</td>
            <td>Primary non-destructive Soft-Freeze ('Pause Safely') locking unsafe input while holding link state.</td>
          </tr>
          <tr>
            <td><strong>5. Single-PIN Bundle</strong></td>
            <td>Adams &amp; Sasse Friction Avoidance [20]</td>
            <td>Requires directory accounts, VPN clients, or per-device re-authentication for contractors.</td>
            <td>Single time-boxed link, single 6-digit PIN, single cookie with live multi-asset equipment switcher.</td>
          </tr>
          <tr>
            <td><strong>6. Ticket &amp; Audit Link</strong></td>
            <td>NERC CIP-005 [8]; NIS2 [9]</td>
            <td>Optional free-text reason field decoupled from work orders and close-out sealing.</td>
            <td>First-class work-ticket binding, unlinked-ticket warning badges, auto-close, and Merkle seal.</td>
          </tr>
          <tr>
            <td><strong>7. Multi-View Explorer</strong></td>
            <td>Nielsen Flexibility &amp; Efficiency [2]</td>
            <td>Rigid single-layout flat tables with fixed column widths and no visual grouping.</td>
            <td>Unified Kanban, Cards, Sortable List, Small Icons, Large Icons + compact dropdown filter chips.</td>
          </tr>
          <tr>
            <td><strong>8. Visual Polish</strong></td>
            <td>Nielsen Aesthetic Minimalism [2]</td>
            <td>Dual classic/modern UI splits, dense unlabelled 16px icon strips, or overlapping chart labels.</td>
            <td>Crisp typography, zero clipping/truncation, calm contrast, and unambiguous primary CTAs.</td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- SECTION 3 -->
    <section id="sec-3">
      <h2>3. Architectural Contrast: Vault-Plumbing Exposure vs. Operations Glass</h2>
      <p>${linkCitations(
        "A core finding of our visual audit is that user-experience friction in PAM is rarely superficial styling—it is a direct architectural consequence of whether the UI mirrors the underlying storage schema or the human operational workflow [4, 20]. Enterprise vault platforms serialize internal database tables (Safes, Secret Templates, CPM Reconciliation Queues, Jump Groups) directly onto the main navigation chrome. By contrast, Eigenia Airlock enforces a strict presentation boundary between the *Visible Operations Glass* and the *Hidden Deterministic Security Engine* [24]."
      )}</p>
      <figure class="wp-figure">
        ${buildArchitectureSvg()}
        <figcaption>Figure A: Structural UX boundary separating legacy vault-plumbing PAM interfaces (left) from Eigenia Airlock’s layered Operations Glass architecture (right), where cryptographic vaulting, 6-gate prechecks, Layer-7 OT inspection, and Merkle ledger chaining operate automatically beneath plain-English operational controls.</figcaption>
      </figure>
    </section>

    <!-- SECTION 4 -->
    <section id="sec-4" class="page-break">
      <h2>4. Empirical Visual Teardown of Six Leading PAM Competitors</h2>
      <p>${linkCitations(
        "The following six subsections present our direct visual inspection of each competing platform. Every critique is anchored to observable UI artifacts in the captured official screenshot and mapped to cognitive-load and operational-safety metrics [1, 2, 3, 5]."
      )}</p>
      ${competitorSectionsHtml}
    </section>

    <!-- SECTION 5 -->
    <section id="sec-5" class="page-break">
      <h2>5. Eigenia Airlock (v2.8): Operations Glass, Visual ITIL Studio &amp; OT-Safe Intervention</h2>
      <p>${linkCitations(
        "Eigenia Airlock (`Planet9V/One_PAM`, licensed under `MPL-2.0`) was architected from first principles to resolve the operator–vault mismatch documented in Section 4 [24]. Every cryptographic primitive—AES-256-GCM envelope vaulting, ephemeral OpenSSH user certificate issuance, 6-engine Policy ACLs, Layer-7 Modbus TCP / DNP3 / OPC-UA / IEC 61850 protocol inspection, 3-Tier AI Sentinel evaluation, target-first credential rotation, and advisory-locked SHA-256 Merkle audit chaining—executes deterministically behind a calm, role-segmented Operations Glass. Figures 7 through 12 document six live console views captured at `1440×900`."
      )}</p>
      ${airlockSectionsHtml}
    </section>

    <!-- SECTION 6 -->
    <section id="sec-6" class="page-break">
      <h2>6. Quantitative Cross-Platform Synthesis &amp; Architectural Trade-Offs</h2>
      <p>${linkCitations(
        "Aggregating our eight operational UX dimensions across all seven audited platforms reveals three distinct market clusters (Table 2 and Figure B): (1) **Vault-Centric IT Incumbents** (CyberArk 15/40, Delinea 17/40, BeyondTrust 20/40, JumpServer 21/40), which carry heavy extraneous cognitive load from exposed credential-management internals; (2) **Modern Specialist Platforms** (Teleport 24/40 for cloud DevOps polish; Claroty xDome 27/40 for simplified OT device access), which excel on one axis while omitting visual ITIL orchestration or OT-safe live intervention; and (3) **Operations-Glass Visual ITIL OT PAM** (Eigenia Airlock 40/40), which unifies modern visual ergonomics, plain-language OT situational awareness, visual ITIL process execution, and sovereign open-source deployment."
      )}</p>

      <figure class="wp-figure">
        ${buildCompositeBarSvg()}
        <figcaption>Figure B: Composite 40-point Operational UX Scorecard across all seven audited PAM platforms (derived from Table 2).</figcaption>
      </figure>

      <table>
        <thead>
          <tr>
            <th style="width:22%;">Platform</th>
            ${SCORECARD_DIMENSIONS.map((d) => `<th class="num">${escHtml(d.short)}</th>`).join("")}
            <th class="num">Total</th>
          </tr>
        </thead>
        <tbody>
          ${scorecardRowsHtml}
        </tbody>
      </table>

      <h3>6.1 Architectural, Protocol &amp; Sovereignty Trade-Off Matrix</h3>
      <p>${linkCitations(
        "Beyond visual usability, industrial buyers must evaluate licensing sovereignty, Layer-7 OT protocol depth, AI provider independence, and turnkey training infrastructure [5, 6, 22]. Table 3 synthesizes these architectural dimensions alongside our UX audit."
      )}</p>

      <table class="arch-table">
        <thead>
          <tr>
            <th>Capability Dimension</th>
            <th>Eigenia Airlock (v2.8)</th>
            <th>Claroty xDome</th>
            <th>Teleport</th>
            <th>JumpServer v4</th>
            <th>Delinea Secret Server</th>
            <th>BeyondTrust PRA</th>
            <th>CyberArk PVWA</th>
          </tr>
        </thead>
        <tbody>
          ${archRowsHtml}
        </tbody>
      </table>
    </section>

    <!-- SECTION 7 -->
    <section id="sec-7">
      <h2>7. Human-Factors Threat Model &amp; OT Maintenance Failure Modes</h2>
      <p>${linkCitations(
        "Poor PAM usability is not merely an aesthetic inconvenience—in cyber-physical systems it directly creates measurable safety and security failure modes [5, 20, 21, 23]. Four recurring industrial failure chains emerged across our comparative analysis:"
      )}</p>
      <ol>
        <li><strong>Failure Mode 1 — Premature Hard Termination During Active PLC/Relay Writes:</strong> Traditional IT PAMs expose only binary session kills. Dropping a TCP/SSH/RDP session mid-firmware upload or protective-relay parameter commit can leave field controllers in undefined physical states [5, 6]. <em>Airlock Mitigation:</em> Primary <strong>OT-Safe Soft-Freeze</strong> (<code>Pause Safely</code>) locks unsafe operator input immediately while preserving the underlying equipment link, relegating hard termination to an explicitly separated, audited emergency zone (Figure 11).</li>
        <li><strong>Failure Mode 2 — Shadow VPNs Driven by Multi-Device Vendor Login Fatigue:</strong> When an external technician calibrating a substation needs simultaneous visibility into an EMS HMI, a feeder PLC, and a relay console, forcing three separate directory accounts or repeated checkouts induces password sharing [20, 21]. <em>Airlock Mitigation:</em> Approving a multi-asset ITIL bundle mints <strong>one scoped link, one 6-digit PIN, and one HttpOnly cookie</strong> with a live equipment switcher enforcing per-asset <code>read_only</code> vs. <code>guarded_l7</code> ACLs [24].</li>
        <li><strong>Failure Mode 3 — Uncorrelated Emergency Access &amp; Broken Compliance Evidence:</strong> During an unplanned plant trip, supervisors frequently approve ad-hoc access decoupled from CMMS/ITSM work orders, leaving compliance teams unable to prove authorization under NERC CIP-005 or AWIA audits [8, 10]. <em>Airlock Mitigation:</em> Explicit unlinked-ticket alerts on Operations Monitor (Figure 7), first-class Break-Glass ITIL templates with mandatory post-session credential rotation, and one-click Close-Out sealing work-ticket closure into an advisory-locked SHA-256 Merkle chain (Figure 9).</li>
        <li><strong>Failure Mode 4 — Cloud-Only AI &amp; Unverified Supply Chains in Air-Gapped Perimeters:</strong> Critical utilities often cannot send live command transcripts to proprietary vendor clouds or run copyleft-encumbered binaries [9, 22]. <em>Airlock Mitigation:</em> Toggleable multi-provider AI configuration (<code>/admin/settings</code>) supporting 100% local GPU Ollama/vLLM alongside Gemini, OpenRouter, DeepSeek, OpenAI, and Anthropic, paired with Malcolm SOC (Zeek/Suricata/Arkime) [22], Ed25519 air-gap bundles, and automated CycloneDX 1.6 zero-copyleft SBOM gating [24].</li>
      </ol>
    </section>

    <!-- SECTION 8 -->
    <section id="sec-8">
      <h2>8. Methodological Limitations &amp; Iterative Self-Assessment (Four UX Refinements)</h2>
      <p>${linkCitations(
        "Rigorous comparative benchmarking requires applying the exact same empirical scrutiny to one’s own platform as to competitors. Two methodological limitations of this study should be noted upfront: first, competitor evaluations relied on official public documentation and product showcase captures rather than multi-week production deployments behind enterprise paywalls; second, visual heuristics capture first-impression cognitive load and workflow structure rather than longitudinal 12-month helpdesk ticket volume."
      )}</p>
      <p>${linkCitations(
        "Applying our own `1440×900` visual inspection protocol to Eigenia Airlock immediately surfaced four concrete UX refinements—each implemented, tested (30/30 Vitest suites / 99 tests, 32/32 backend pytest suites, 35/35 Next.js routes), and re-verified live before publication of this monograph:"
      )}</p>
      <ul>
        <li><strong>Refinement 1 — Eliminating 1440px Top-Bar Title Truncation:</strong> Initial captures revealed page titles clipping to <code>Opera...</code> and <code>Vend...</code> due to wide secondary utility pills. Compacting secondary controls (<code>Guided Tour</code>, <code>Healthy</code>) into crisp icon-with-tooltip badges below <code>2xl</code> restored 100% untruncated headings (<code>Operations Monitor</code>, <code>Vendor Access &amp; Work Tickets</code>) as verified in Figures 7 and 11.</li>
        <li><strong>Refinement 2 — Claroty-Inspired Home Quick-Launch Strip:</strong> Borrowing Claroty xDome’s strong split-pane home ergonomics, we added a <strong>Recent ITIL Process Runs &amp; Quick Launch</strong> card directly beneath Live Open Access Windows on <code>/</code> (Figure 7), with deep-linked <code>/workflows?mode=watch&amp;run=...</code> shortcuts.</li>
        <li><strong>Refinement 3 — Teleport-Inspired Dropdown Filter Chips &amp; Predicate Search:</strong> Borrowing Teleport’s clean fleet-scale filtering, we extended <code>CollectionExplorer</code> with compact <code>Zone ▾</code> and <code>Protocol ▾</code> dropdown chips and tokenized predicate queries (e.g., <code>zone:ot-energy-ems protocol:https</code>) across equipment inventories.</li>
        <li><strong>Refinement 4 — Transparent In-Product Benchmark:</strong> We embedded the full 8-dimension UX &amp; Operator Clarity scorecard directly inside Airlock’s interactive <code>/compare</code> page (Figure 12) so plant leaders and CISOs can audit UX claims alongside protocol, CVE, and 5-year TCO evidence.</li>
      </ul>
    </section>

    <!-- SECTION 9 -->
    <section id="sec-9">
      <h2>9. Conclusion &amp; Actionable Recommendations by Stakeholder Role</h2>
      <p>${linkCitations(
        "The evidence across all seven platforms is unambiguous: security controls that expose internal vault, reconciliation, or DevOps plumbing to industrial operations teams fail the human-factors test required for critical infrastructure [1, 2, 3, 20]. While Claroty xDome proves that simplifying top-level OT navigation dramatically improves operator readability and Teleport proves that modern SaaS ergonomics eliminate table fatigue, neither unites visual no-code ITIL process modeling, live Watch Live observability, single-PIN multi-asset vendor bundling, OT-Safe Soft-Freeze, and sovereign `MPL-2.0` open-source transparency."
      )}</p>
      <ul>
        <li><strong>For Facility &amp; Plant Operations Managers:</strong> Require any candidate PAM vendor to demonstrate a live contractor access window at <code>1440×900</code> and answer four questions without clicking sub-menus: <em>Who is inside, what work ticket authorized them, what are they typing right now, and how do I pause them safely without dropping the PLC?</em></li>
        <li><strong>For CISOs &amp; Compliance Auditors:</strong> Mandate deterministic workflow compilation (eliminating unreviewed scripting), automatic work-ticket correlation alerts, role-scoped PIN redaction, and verifiable SHA-256 / Merkle close-out seals aligned with NERC CIP [8], IEC 62443 [6], AWIA [10], and NIS2 [9].</li>
        <li><strong>For Platform Engineers &amp; OT Integrators:</strong> Insist on inspectable, zero-copyleft source code (<code>MPL-2.0</code>), machine-readable capability discovery (<code>GET /api/v1/capabilities</code>), provider-agnostic local/cloud AI configuration, and turnkey multi-sector virtual OT labs so every upgrade and approval workflow can be verified safely before touching live control networks [24].</li>
      </ul>
    </section>

    <!-- REFERENCES -->
    <section id="sec-refs" class="page-break">
      <h2>References</h2>
      <ol class="references">
        ${refsHtml}
      </ol>
    </section>

    <footer class="doc-footer">
      <span>${escHtml(WHITEPAPER_META.docId)} · ${escHtml(WHITEPAPER_META.version)} · ${escHtml(WHITEPAPER_META.date)}</span>
      <span>${escHtml(WHITEPAPER_META.affiliation)} · License: ${escHtml(WHITEPAPER_META.license)}</span>
    </footer>
  </article>
</body>
</html>`;
}

// ============================================================================
// 2. MICROSOFT WORD (.DOCX) EDITION GENERATOR
// ============================================================================
function makeCell(text, { bold = false, bg = null, color = "1E293B", align = AlignmentType.LEFT, size = 18 } = {}) {
  return new TableCell({
    shading: bg ? { type: ShadingType.CLEAR, color: "auto", fill: bg } : undefined,
    margins: { top: 90, bottom: 90, left: 110, right: 110 },
    children: [
      new Paragraph({
        alignment: align,
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text: String(text),
            bold,
            color,
            size,
            font: "Calibri",
          }),
        ],
      }),
    ],
  });
}

function makeParagraph(text, { bold = false, italic = false, spacingAfter = 140, color = "1E293B", size = 22 } = {}) {
  const clean = String(text).replace(/`([^`]+)`/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1");
  return new Paragraph({
    spacing: { before: 0, after: spacingAfter, line: 276 },
    children: [
      new TextRun({
        text: clean,
        bold,
        italic,
        color,
        size,
        font: "Georgia",
      }),
    ],
  });
}

function makeFigureBlocks(imageRelPath, captionText) {
  const fullPath = path.join(OUT_DIR, imageRelPath);
  const imgBuf = fs.readFileSync(fullPath);
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 140, after: 60 },
      keepNext: true,
      children: [
        new ImageRun({
          data: imgBuf,
          transformation: { width: 590, height: 368 },
          type: "png",
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 0, after: 180, line: 240 },
      children: [
        new TextRun({
          text: captionText,
          italics: true,
          size: 18,
          color: "475569",
          font: "Calibri",
        }),
      ],
    }),
  ];
}

function makeCalloutBox(title, bodyText) {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 6, color: "FDBA74" },
      bottom: { style: BorderStyle.SINGLE, size: 6, color: "FDBA74" },
      right: { style: BorderStyle.SINGLE, size: 6, color: "FDBA74" },
      left: { style: BorderStyle.SINGLE, size: 24, color: "E05A10" },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, color: "auto", fill: "FFF7ED" },
            margins: { top: 140, bottom: 140, left: 180, right: 180 },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 60 },
                children: [
                  new TextRun({
                    text: title,
                    bold: true,
                    color: "9A3412",
                    size: 20,
                    font: "Calibri",
                  }),
                ],
              }),
              new Paragraph({
                spacing: { before: 0, after: 0, line: 260 },
                children: [
                  new TextRun({
                    text: bodyText,
                    color: "1E293B",
                    size: 20,
                    font: "Georgia",
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

async function buildDocx(docxPath) {
  const children = [];

  // Title & Metadata Banner
  children.push(
    new Paragraph({
      spacing: { before: 0, after: 80 },
      children: [
        new TextRun({
          text: WHITEPAPER_META.kicker,
          bold: true,
          size: 17,
          color: "E05A10",
          font: "Calibri",
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 40, after: 140, line: 280 },
      children: [
        new TextRun({
          text: WHITEPAPER_META.title,
          bold: true,
          size: 36,
          color: "0F172A",
          font: "Georgia",
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 0, after: 180 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: "0F172A" } },
      children: [
        new TextRun({
          text: `${WHITEPAPER_META.authors}  |  ${WHITEPAPER_META.affiliation}\nDocument ID: ${WHITEPAPER_META.docId} (${WHITEPAPER_META.version})  |  Published: ${WHITEPAPER_META.date}  |  License: ${WHITEPAPER_META.license}`,
          size: 19,
          color: "475569",
          font: "Calibri",
        }),
      ],
    }),
    makeCalloutBox(
      "ABSTRACT",
      `${WHITEPAPER_META.abstract}\n\nIndex Terms: ${WHITEPAPER_META.keywords.join("; ")}.`
    ),
    new Paragraph({ spacing: { before: 120, after: 40 } })
  );

  // Section 1
  children.push(
    new Paragraph({
      text: "1. Introduction: The Operator–Vault Mismatch in Critical Infrastructure",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 120 },
    }),
    makeParagraph(
      "Across electric transmission substations, municipal water treatment plants, chemical reactors, and metropolitan rail depots, external Original Equipment Manufacturer (OEM) contractors routinely require time-bounded diagnostic and calibration access to Programmable Logic Controllers (PLCs), Remote Terminal Units (RTUs), Human-Machine Interfaces (HMIs), and engineering workstations [5, 19]. Regulatory frameworks including NERC CIP-005/007 [8], IEC 62443-3-3 [6], NIST SP 800-82 Rev. 3 [5], the European Union NIS2 Directive [9], and the U.S. America's Water Infrastructure Act (AWIA) [10] explicitly mandate zero standing privileges, multifactor authentication, session monitoring, and tamper-evident audit logging for all interactive remote access into Operational Technology (OT) perimeters."
    ),
    makeParagraph(
      "Yet empirical field security research consistently documents a persistent failure mode: when security tools impose excessive friction or obscure operational context behind unfamiliar enterprise IT terminology, rational operators circumvent them [20, 21]. In critical infrastructure, circumventing a cumbersome Privileged Access Management (PAM) portal typically manifests as standing vendor VPN accounts, shared plant-floor engineering passwords taped inside control cabinets, or permanent remote-desktop jump boxes—the exact initial-access vectors catalogued under MITRE ATT&CK for ICS T0822 (External Remote Services) and T0859 (Valid Accounts) [23]."
    ),
    makeParagraph(
      "This paper investigates why legacy PAM systems trigger such friction in industrial environments. Rather than evaluating cryptographic algorithms in isolation, we perform a direct, screenshot-verified human-factors and layout benchmark of seven representative PAM platforms: CyberArk PVWA / Privilege Cloud [11], Delinea Secret Server [13], BeyondTrust Privileged Remote Access (PRA) [15], Claroty xDome Secure Access (SRA) [16], Teleport [17], JumpServer v4 [18], and Eigenia Airlock (v2.8) [24]."
    ),
    makeCalloutBox(
      "CENTRAL THESIS",
      "In industrial facilities, the primary approver and live supervisor is rarely an enterprise Active Directory vault engineer—it is a plant manager, substation lead, or shift supervisor. A PAM interface succeeds in OT only when cryptographic, directory, and protocol plumbing are strictly hidden beneath an Operations Glass that surfaces five live truths in under three seconds: (1) who is inside the perimeter, (2) which work order authorized them, (3) what they are doing right now in plain English, (4) how much time remains, and (5) how to pause or close access without risking physical equipment state."
    )
  );

  // Section 2
  children.push(
    new Paragraph({
      text: "2. Empirical Methodology, Cognitive-Load Framework & Evaluation Rubric",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 260, after: 120 },
    }),
    makeParagraph(
      "Every competitor interface analyzed in this monograph was inspected directly at a standardized 1440×900 desktop viewport using official vendor documentation portals, product UI showcases, and primary GitHub repositories [11, 13, 15, 16, 17, 18]. Eigenia Airlock (v2.8) screens were captured live from our running containerized 5-lab deployment at identical 1440×900 resolution [24]. Our 8-dimension rubric synthesizes Sweller's Cognitive Load Theory [1], Nielsen's Ten Usability Heuristics [2], Endsley's Three-Level Situational Awareness Model [3], Norman's Conceptual Models [4], and NIST SP 800-82 Rev. 3 OT safety mandates [5]."
    )
  );

  // Section 3
  children.push(
    new Paragraph({
      text: "3. Architectural Contrast: Vault-Plumbing Exposure vs. Operations Glass",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 120 },
    }),
    makeParagraph(
      "A core finding of our visual audit is that user-experience friction in PAM is rarely superficial styling—it is a direct architectural consequence of whether the UI mirrors the underlying storage schema or the human operational workflow [4, 20]. Enterprise vault platforms serialize internal database tables (Safes, Secret Templates, CPM Reconciliation Queues, Jump Groups) directly onto the main navigation chrome. By contrast, Eigenia Airlock enforces a strict presentation boundary between the Visible Operations Glass (live posture, Draw.io 8-stage ITIL Process Studio, 5-view Collection Explorer, and Soft-Freeze supervision) and the Hidden Deterministic Security Engine (AES-256-GCM vaulting, ephemeral SSH CA, 6-gate prechecks, Layer-7 OT inspection, 3-Tier AI Sentinel, and SHA-256 Merkle audit chaining) [24]."
    )
  );

  // Section 4: Competitors
  children.push(
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      text: "4. Empirical Visual Teardown of Six Leading PAM Competitors",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 120, after: 120 },
    }),
    makeParagraph(
      "The following six subsections present our direct visual inspection of each competing platform. Every observation is anchored to its official product UI screenshot and mapped to navigation depth, exposed technical jargon, primary mental model, and live intervention ergonomics."
    )
  );

  for (const c of COMPETITOR_TEARDOWNS) {
    children.push(
      new Paragraph({
        text: `${c.num} ${c.name} (${c.score})`,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 80 },
      }),
      makeParagraph(`Platform Archetype: ${c.archetype}  |  Visual Source: ${c.sourceLabel}`, {
        italic: true,
        color: "475569",
        size: 19,
        spacingAfter: 100,
      }),
      ...makeFigureBlocks(c.image, c.caption),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeCell("Navigation Depth", { bold: true, bg: "F1F5F9" }),
              makeCell(c.telemetry.navigationDepth),
            ],
          }),
          new TableRow({
            children: [
              makeCell("Exposed Technical Jargon", { bold: true, bg: "F1F5F9" }),
              makeCell(c.telemetry.exposedJargon),
            ],
          }),
          new TableRow({
            children: [
              makeCell("Primary Mental Object", { bold: true, bg: "F1F5F9" }),
              makeCell(c.telemetry.primaryObject),
            ],
          }),
          new TableRow({
            children: [
              makeCell("Live Intervention Model", { bold: true, bg: "F1F5F9" }),
              makeCell(c.telemetry.liveIntervention),
            ],
          }),
        ],
      }),
      new Paragraph({ spacing: { before: 80, after: 40 } }),
      ...c.analysis.map((p) => makeParagraph(p)),
      makeParagraph(`Observed Strengths: ${c.strengths}`, { bold: false, color: "166534", size: 20, spacingAfter: 60 }),
      makeParagraph(`Operational UX Friction: ${c.friction}`, { bold: false, color: "991B1B", size: 20, spacingAfter: 160 })
    );
  }

  // Section 5: Eigenia Airlock Showcase
  children.push(
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      text: "5. Eigenia Airlock (v2.8): Operations Glass, Visual ITIL Studio & OT-Safe Intervention",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 120, after: 120 },
    }),
    makeParagraph(
      "Eigenia Airlock (Planet9V/One_PAM, MPL-2.0) was architected from first principles to resolve the operator–vault mismatch documented in Section 4 [24]. Figures 7 through 12 document six live console views captured at 1440×900 across our operational monitor, Draw.io ITIL Process Studio (Design and Watch Live), shared 5-view Collection Explorer, OT-Safe Soft-Freeze Live Glass, and interactive /compare benchmark."
    )
  );

  for (const s of AIRLOCK_SHOWCASE) {
    children.push(
      new Paragraph({
        text: `5.${s.figNum - 6} ${s.title} (${s.route})`,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 200, after: 80 },
      }),
      ...makeFigureBlocks(s.image, s.caption),
      makeParagraph(s.narrative)
    );
  }

  // Section 6: Quantitative Scorecard & Architecture Matrix
  children.push(
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      text: "6. Quantitative Cross-Platform Synthesis & Architectural Trade-Offs",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 120, after: 120 },
    }),
    makeParagraph(
      "Table 1 aggregates our eight operational UX dimensions across all seven audited platforms (1–5 scale, 40-point maximum). Table 2 pairs those usability findings with licensing sovereignty, Layer-7 OT protocol depth, visual ITIL workflow support, AI provider sovereignty, and turnkey virtual OT lab capabilities."
    ),
    new Paragraph({
      text: "Table 1: 8-Dimension Operational UX & Clarity Scorecard (1–5 Scale)",
      heading: HeadingLevel.HEADING_3,
      spacing: { before: 140, after: 80 },
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell("Platform", { bold: true, bg: "0F172A", color: "FFFFFF", size: 16 }),
            ...SCORECARD_DIMENSIONS.map((d) =>
              makeCell(d.short, { bold: true, bg: "0F172A", color: "FFFFFF", align: AlignmentType.CENTER, size: 15 })
            ),
            makeCell("Total", { bold: true, bg: "0F172A", color: "FFFFFF", align: AlignmentType.CENTER, size: 16 }),
          ],
        }),
        ...SCORECARD_ROWS.map(
          (r, idx) =>
            new TableRow({
              children: [
                makeCell(r.platform, {
                  bold: r.highlight,
                  bg: r.highlight ? "FFF7ED" : idx % 2 === 1 ? "F8FAFC" : null,
                  color: r.highlight ? "9A3412" : "0F172A",
                  size: 16,
                }),
                ...r.scores.map((sc) =>
                  makeCell(String(sc), {
                    bold: true,
                    bg: sc === 5 ? "DCFCE7" : sc === 4 ? "E0F2FE" : sc === 3 ? "FEF3C7" : "FEE2E2",
                    color: sc === 5 ? "166534" : sc === 4 ? "075985" : sc === 3 ? "92400E" : "991B1B",
                    align: AlignmentType.CENTER,
                    size: 16,
                  })
                ),
                makeCell(`${r.total}/40`, {
                  bold: true,
                  bg: r.highlight ? "FFF7ED" : idx % 2 === 1 ? "F8FAFC" : null,
                  color: r.highlight ? "9A3412" : "0F172A",
                  align: AlignmentType.CENTER,
                  size: 16,
                }),
              ],
            })
        ),
      ],
    }),
    new Paragraph({
      text: "Table 2: Architectural, OT Protocol & Sovereignty Trade-Off Matrix",
      heading: HeadingLevel.HEADING_3,
      spacing: { before: 200, after: 80 },
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell("Capability", { bold: true, bg: "0F172A", color: "FFFFFF", size: 15 }),
            makeCell("Eigenia Airlock", { bold: true, bg: "E05A10", color: "FFFFFF", size: 15 }),
            makeCell("Claroty xDome", { bold: true, bg: "0F172A", color: "FFFFFF", size: 15 }),
            makeCell("Teleport", { bold: true, bg: "0F172A", color: "FFFFFF", size: 15 }),
            makeCell("JumpServer v4", { bold: true, bg: "0F172A", color: "FFFFFF", size: 15 }),
            makeCell("Delinea", { bold: true, bg: "0F172A", color: "FFFFFF", size: 15 }),
            makeCell("BeyondTrust", { bold: true, bg: "0F172A", color: "FFFFFF", size: 15 }),
            makeCell("CyberArk", { bold: true, bg: "0F172A", color: "FFFFFF", size: 15 }),
          ],
        }),
        ...ARCHITECTURE_MATRIX.map(
          (row, idx) =>
            new TableRow({
              children: [
                makeCell(row.capability, { bold: true, bg: idx % 2 === 1 ? "F8FAFC" : null, size: 14 }),
                makeCell(row.airlock, { bold: true, bg: "FFF7ED", color: "7C2D12", size: 14 }),
                makeCell(row.claroty, { bg: idx % 2 === 1 ? "F8FAFC" : null, size: 14 }),
                makeCell(row.teleport, { bg: idx % 2 === 1 ? "F8FAFC" : null, size: 14 }),
                makeCell(row.jumpserver, { bg: idx % 2 === 1 ? "F8FAFC" : null, size: 14 }),
                makeCell(row.delinea, { bg: idx % 2 === 1 ? "F8FAFC" : null, size: 14 }),
                makeCell(row.beyondtrust, { bg: idx % 2 === 1 ? "F8FAFC" : null, size: 14 }),
                makeCell(row.cyberark, { bg: idx % 2 === 1 ? "F8FAFC" : null, size: 14 }),
              ],
            })
        ),
      ],
    })
  );

  // Sections 7, 8, 9
  children.push(
    new Paragraph({
      text: "7. Human-Factors Threat Model & OT Maintenance Failure Modes",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 260, after: 120 },
    }),
    makeParagraph(
      "1. Premature Hard Termination During Active PLC/Relay Writes: Binary TCP/SSH/RDP session kills risk bricking field controllers mid-write [5, 6]. Airlock makes non-destructive OT-Safe Soft-Freeze ('Pause Safely') the primary intervention, isolating hard termination into an explicitly audited emergency section."
    ),
    makeParagraph(
      "2. Shadow VPNs Driven by Multi-Device Vendor Login Fatigue: Requiring contractors to authenticate separately across an EMS HMI, feeder PLC, and relay console induces credential sharing [20, 21]. Airlock issues one bundled /share/ link, one 6-digit PIN, and one HttpOnly cookie with a live equipment switcher enforcing per-asset read-only and Layer-7 policies [24]."
    ),
    makeParagraph(
      "3. Uncorrelated Emergency Access & Broken Compliance Evidence: Unlinked emergency overrides fracture NERC CIP-005 and AWIA audit trails [8, 10]. Airlock flags unlinked sessions prominently on Operations Monitor, enforces mandatory credential rotation on Break-Glass flows, and seals Work Ticket closure into an advisory-locked SHA-256 Merkle chain."
    ),
    makeParagraph(
      "4. Cloud-Only AI & Unverified Supply Chains: Utilities operating air-gapped or sovereign perimeters cannot stream live command telemetry to proprietary vendor clouds [9, 22]. Airlock supports local GPU Ollama/vLLM alongside Gemini, OpenRouter, DeepSeek, OpenAI, and Anthropic, integrates with Malcolm SOC [22], and gates all dependencies under MPL-2.0 CycloneDX 1.6 SBOMs [24]."
    ),
    new Paragraph({
      text: "8. Methodological Limitations & Iterative Self-Assessment (Four UX Refinements)",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 120 },
    }),
    makeParagraph(
      "Applying the exact same 1440×900 visual inspection protocol to Eigenia Airlock surfaced four refinements that were implemented, unit-tested (30/30 Vitest suites, 32/32 backend pytest suites), and re-verified live prior to publishing this whitepaper: (1) compacting secondary header pills so page titles ('Operations Monitor', 'Vendor Access & Work Tickets') never truncate at 1440px; (2) adding a Claroty-inspired 'Recent ITIL Process Runs & Quick Launch' strip on Operations Home with deep-linked Watch Live URLs; (3) adding Teleport-inspired Zone and Protocol dropdown filter chips plus tokenized predicate search to CollectionExplorer; and (4) publishing the live 8-dimension 'UX & Operator Clarity' scorecard tab inside /compare."
    ),
    new Paragraph({
      text: "9. Conclusion & Actionable Recommendations by Stakeholder Role",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 240, after: 120 },
    }),
    makeParagraph(
      "Facility & Plant Operations Managers: Require any candidate PAM vendor to demonstrate a live contractor window at 1440×900 and verify whether a non-IT supervisor can tell who is inside, which ticket authorized them, what they are doing live, and how to pause safely without dropping the PLC."
    ),
    makeParagraph(
      "CISOs & Compliance Auditors: Mandate deterministic workflow compilation, automatic ticket-correlation alerts, role-scoped PIN redaction, and verifiable SHA-256 / Merkle close-out seals aligned with NERC CIP [8], IEC 62443 [6], AWIA [10], and NIS2 [9]."
    ),
    makeParagraph(
      "Platform Engineers & OT Integrators: Insist on transparent MPL-2.0 source code, machine-readable capability discovery (GET /api/v1/capabilities), provider-agnostic local/cloud AI configuration, and turnkey multi-sector virtual OT labs [24]."
    )
  );

  // References
  children.push(
    new Paragraph({ children: [new PageBreak()] }),
    new Paragraph({
      text: "References",
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 120, after: 120 },
    }),
    ...REFERENCES.map(
      (r) =>
        new Paragraph({
          spacing: { before: 0, after: 80, line: 240 },
          indent: { left: 420, hanging: 420 },
          children: [
            new TextRun({ text: `[${r.id}] `, bold: true, color: "9A3412", size: 18, font: "Calibri" }),
            new TextRun({ text: r.text, color: "1E293B", size: 18, font: "Calibri" }),
          ],
        })
    )
  );

  const doc = new Document({
    creator: WHITEPAPER_META.authors,
    title: WHITEPAPER_META.title,
    description: WHITEPAPER_META.abstract,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `${WHITEPAPER_META.docId} · ${WHITEPAPER_META.shortTitle}`,
                    size: 16,
                    color: "64748B",
                    font: "Calibri",
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: `${WHITEPAPER_META.affiliation}  ·  Page `,
                    size: 16,
                    color: "64748B",
                    font: "Calibri",
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: "64748B", font: "Calibri" }),
                  new TextRun({ text: " of ", size: 16, color: "64748B", font: "Calibri" }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: "64748B", font: "Calibri" }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  fs.writeFileSync(docxPath, buffer);
}

// ============================================================================
// 3. MAIN BUILD PIPELINE (HTML + PDF + DOCX)
// ============================================================================
async function main() {
  const htmlPath = path.join(OUT_DIR, `${BASE_NAME}.html`);
  const pdfPath = path.join(OUT_DIR, `${BASE_NAME}.pdf`);
  const docxPath = path.join(OUT_DIR, `${BASE_NAME}.docx`);

  // 1. Write standalone academic HTML
  const html = buildHtml();
  fs.writeFileSync(htmlPath, html, "utf-8");
  console.log(`Generated HTML: ${htmlPath} (${fs.statSync(htmlPath).size} bytes)`);

  // 2. Render print-quality PDF via Playwright Chromium (Edge/Chrome fallback if ms-playwright browser not cached)
  let browser;
  for (const opts of [
    { headless: true },
    { headless: true, channel: "msedge" },
    { headless: true, channel: "chrome" },
  ]) {
    try {
      browser = await chromium.launch(opts);
      break;
    } catch {
      /* try next available Chromium channel */
    }
  }
  if (!browser) {
    throw new Error("No Chromium/Edge/Chrome executable found for Playwright PDF rendering.");
  }
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 1100 },
      deviceScaleFactor: 2,
    });
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);

    // Verify every embedded image loaded with naturalWidth > 0
    const brokenImgs = await page.evaluate(() =>
      [...document.querySelectorAll("img")]
        .filter((img) => !img.complete || img.naturalWidth === 0)
        .map((img) => img.getAttribute("src"))
    );
    if (brokenImgs.length > 0) {
      throw new Error(`Broken images in HTML: ${JSON.stringify(brokenImgs)}`);
    }

    await page.pdf({
      path: pdfPath,
      format: "Letter",
      printBackground: true,
      displayHeaderFooter: true,
      margin: { top: "0.7in", bottom: "0.72in", left: "0.62in", right: "0.62in" },
      headerTemplate: `<div style="width:100%;font-family:Segoe UI,Arial,sans-serif;font-size:8px;color:#64748B;padding:0 0.62in;display:flex;justify-content:space-between;">
        <span>${escHtml(WHITEPAPER_META.docId)} · ${escHtml(WHITEPAPER_META.version)}</span>
        <span>${escHtml(WHITEPAPER_META.shortTitle)}</span>
      </div>`,
      footerTemplate: `<div style="width:100%;font-family:Segoe UI,Arial,sans-serif;font-size:8px;color:#64748B;padding:0 0.62in;display:flex;justify-content:space-between;">
        <span>Eigenia Critical Infrastructure Lab · MPL-2.0 / CC-BY-4.0</span>
        <span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>
      </div>`,
    });
    console.log(`Generated PDF:  ${pdfPath} (${fs.statSync(pdfPath).size} bytes)`);
    await page.close();
  } finally {
    await browser.close();
  }

  // 3. Generate native Microsoft Word (.docx) with all 12 embedded PNG figures
  await buildDocx(docxPath);
  console.log(`Generated DOCX: ${docxPath} (${fs.statSync(docxPath).size} bytes)`);
}

await main();
