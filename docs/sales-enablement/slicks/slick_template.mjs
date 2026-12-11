/**
 * Swiss-minimalist 2-page US-Letter HTML template generator for Eigenia Airlock slicks.
 * Palette: Paper White (#FFFFFF), Obsidian (#0B0F19), Dutch Orange (#FF4F00), Emerald (#10B981).
 */

import { DEPLOYMENT_OPTIONS } from "./slick_data.mjs";

const EIGENIA_MARK_SVG = `<svg class="mk" viewBox="60 55 470 285" aria-hidden="true">
  <path
    d="M 300,180 C 240,100 160,100 120,140 C 70,180 70,240 120,280 C 160,320 240,320 300,240 C 360,160 440,160 480,200 C 510,230 510,270 480,300 C 440,330 380,310 320,250"
    fill="none" stroke="#0B0F19" stroke-width="26" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M 310,230 C 350,170 410,140 460,100 L 480,85" fill="none" stroke="#FF4F00" stroke-width="28"
    stroke-linecap="round" />
  <polygon points="455,65 515,70 495,125" fill="#FF4F00" />
</svg>`;

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderSlickHtml(slick, { heroDataUri, chartDataUri }) {
  const differentiatorsHtml = slick.differentiators
    .map(
      (d) => `
      <div class="diff-card">
        <div class="diff-num">${escapeHtml(d.num)}</div>
        <h3>${escapeHtml(d.title)}</h3>
        <p>${escapeHtml(d.body)}</p>
      </div>`
    )
    .join("\n");

  const badgesHtml = slick.complianceBadges
    .map(
      (b) => `
      <div class="badge-item">
        <span class="badge-code">${escapeHtml(b.code)}</span>
        <span class="badge-detail">${escapeHtml(b.detail)}</span>
      </div>`
    )
    .join("\n");

  const howHtml = slick.howItWorks
    .map(
      (step) => `
      <div class="beat">
        <div class="beat-top">
          <span class="beat-num">${escapeHtml(step.step)}</span>
          <span class="beat-line"></span>
        </div>
        <h4>${escapeHtml(step.title)}</h4>
        <p>${escapeHtml(step.body)}</p>
      </div>`
    )
    .join("\n");

  const metricsHtml = slick.chartMetrics
    .map(
      (m) => `
      <div class="metric-box">
        <div class="metric-val">${escapeHtml(m.value)}</div>
        <div class="metric-lbl">${escapeHtml(m.label)}</div>
      </div>`
    )
    .join("\n");

  const deployHtml = DEPLOYMENT_OPTIONS.map(
    (opt) => `
      <div class="deploy-card">
        <span class="deploy-tag">${escapeHtml(opt.tag)}</span>
        <h4>${escapeHtml(opt.title)}</h4>
        <p>${escapeHtml(opt.body)}</p>
      </div>`
  ).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Eigenia ${escapeHtml(slick.productName)} ${escapeHtml(slick.editionLabel)} — Product Brief</title>
  <style>
    @page {
      size: Letter;
      margin: 0;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0B0F19;
      font-family: "Inter", -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
      font-size: 9pt;
      line-height: 1.42;
    }

    .page {
      width: 8.5in;
      height: 11in;
      padding: 0.38in 0.50in 0.32in;
      position: relative;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background: #ffffff;
      page-break-after: always;
    }

    .page:last-child {
      page-break-after: auto;
    }

    /* Swiss Masthead */
    header.masthead {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1.5px solid #0B0F19;
      padding-bottom: 7px;
      margin-bottom: 14px;
      flex-shrink: 0;
    }

    .brand-lockup {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .mk {
      height: 16px;
      width: auto;
      display: block;
    }

    .brand-word {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 9.5pt;
      font-weight: 700;
      letter-spacing: 0.26em;
      color: #0B0F19;
    }

    .brand-edition {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 7.4pt;
      font-weight: 700;
      letter-spacing: 0.14em;
      color: #ffffff;
      background: #FF4F00;
      padding: 2px 7px;
      border-radius: 2px;
    }

    .page-meta {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 7.2pt;
      letter-spacing: 0.14em;
      color: #4b5563;
      text-transform: uppercase;
    }

    /* Typography helpers */
    .eyebrow {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 7.1pt;
      font-weight: 700;
      letter-spacing: 0.16em;
      color: #FF4F00;
      text-transform: uppercase;
      margin: 0 0 6px;
    }

    h1 {
      font-size: 21.5pt;
      font-weight: 800;
      line-height: 1.11;
      letter-spacing: -0.028em;
      color: #0B0F19;
      margin: 0 0 8px;
      max-width: 7.35in;
    }

    .positioning {
      font-size: 10pt;
      line-height: 1.44;
      color: #374151;
      margin: 0 0 14px;
      max-width: 7.35in;
      font-weight: 400;
    }

    h2.sec-title {
      font-size: 13pt;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: #0B0F19;
      margin: 0 0 8px;
    }

    /* Hero Screenshot Bezel */
    figure.hero-bezel {
      margin: 0 0 14px;
      background: #0B0F19;
      border-radius: 6px;
      border: 1px solid #1e293b;
      padding: 7px 8px 8px;
      flex-shrink: 0;
    }

    .bezel-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 0 4px 6px;
    }

    .bezel-left {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .live-dot {
      width: 6.5px;
      height: 6.5px;
      border-radius: 50%;
      background: #10B981;
      display: inline-block;
    }

    .bezel-title {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 6.7pt;
      letter-spacing: 0.14em;
      color: #cbd5e1;
      font-weight: 600;
    }

    .bezel-domain {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 6.6pt;
      letter-spacing: 0.10em;
      color: #94a3b8;
    }

    .hero-frame {
      background: #0B0F19;
      border-radius: 4px;
      border: 1px solid #1e293b;
      overflow: hidden;
      height: 4.32in;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .hero-frame img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      object-position: center;
      display: block;
    }

    figure.hero-bezel figcaption {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 6.6pt;
      color: #94a3b8;
      margin-top: 6px;
      padding: 0 2px;
      letter-spacing: 0.02em;
    }

    /* 3 Differentiators */
    .diff-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 14px;
      margin-bottom: 14px;
    }

    .diff-card {
      border-top: 2px solid #0B0F19;
      padding-top: 8px;
    }

    .diff-num {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 7.4pt;
      font-weight: 700;
      color: #FF4F00;
      letter-spacing: 0.12em;
      margin-bottom: 3px;
    }

    .diff-card h3 {
      margin: 0 0 4px;
      font-size: 9.8pt;
      font-weight: 700;
      color: #0B0F19;
      letter-spacing: -0.01em;
    }

    .diff-card p {
      margin: 0;
      font-size: 8.3pt;
      line-height: 1.38;
      color: #374151;
    }

    /* Compliance Badges */
    .compliance-strip {
      border-top: 1px solid #e5e7eb;
      padding-top: 10px;
      margin-bottom: 6px;
    }

    .badges-row {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 8px;
    }

    .badge-item {
      border: 1px solid #d1d5db;
      border-left: 3px solid #FF4F00;
      background: #f9fafb;
      padding: 6px 8px;
      border-radius: 2px;
    }

    .badge-code {
      display: block;
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 7.3pt;
      font-weight: 700;
      color: #0B0F19;
      letter-spacing: 0.04em;
      margin-bottom: 1.5px;
    }

    .badge-detail {
      display: block;
      font-size: 7pt;
      color: #4b5563;
      line-height: 1.22;
    }

    /* Page 2: 4-Beat How It Works */
    .how-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 18px;
    }

    .beat {
      background: #f9fafb;
      border: 1px solid #e5e7eb;
      border-top: 2.5px solid #0B0F19;
      padding: 10px 11px 11px;
      border-radius: 2px;
    }

    .beat-top {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-bottom: 5px;
    }

    .beat-num {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 8pt;
      font-weight: 700;
      color: #FF4F00;
      letter-spacing: 0.10em;
    }

    .beat-line {
      flex: 1;
      height: 1px;
      background: #d1d5db;
    }

    .beat h4 {
      margin: 0 0 4px;
      font-size: 9.2pt;
      font-weight: 700;
      color: #0B0F19;
    }

    .beat p {
      margin: 0;
      font-size: 7.9pt;
      line-height: 1.34;
      color: #374151;
    }

    /* Page 2: Embedded D3 Chart & Economics */
    .chart-section {
      margin-bottom: 18px;
    }

    .chart-subtitle {
      font-size: 8.6pt;
      color: #4b5563;
      margin: -4px 0 9px;
    }

    .chart-layout {
      display: grid;
      grid-template-columns: 1fr 1.85in;
      gap: 12px;
      align-items: stretch;
    }

    .chart-bezel {
      background: #0B0F19;
      border-radius: 6px;
      border: 1px solid #1e293b;
      padding: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      height: 3.30in;
      overflow: hidden;
    }

    .chart-bezel img {
      width: 100%;
      height: 100%;
      object-fit: contain;
      display: block;
    }

    .metrics-col {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
    }

    .metric-box {
      background: #fff7f3;
      border: 1px solid #fed7aa;
      border-left: 3px solid #FF4F00;
      padding: 9px 10px;
      border-radius: 2px;
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
    }

    .metric-val {
      font-size: 14.5pt;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #0B0F19;
      line-height: 1.1;
      margin-bottom: 3px;
    }

    .metric-lbl {
      font-size: 7.4pt;
      line-height: 1.28;
      color: #374151;
    }

    /* Page 2: Deployment Options */
    .deploy-section {
      margin-bottom: 14px;
    }

    .deploy-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
    }

    .deploy-card {
      border-top: 2px solid #FF4F00;
      background: #ffffff;
      border-left: 1px solid #e5e7eb;
      border-right: 1px solid #e5e7eb;
      border-bottom: 1px solid #e5e7eb;
      padding: 8px 9px;
      border-radius: 2px;
    }

    .deploy-tag {
      display: block;
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 6.4pt;
      font-weight: 700;
      letter-spacing: 0.12em;
      color: #FF4F00;
      margin-bottom: 3px;
    }

    .deploy-card h4 {
      margin: 0 0 3px;
      font-size: 8.8pt;
      font-weight: 700;
      color: #0B0F19;
    }

    .deploy-card p {
      margin: 0;
      font-size: 7.6pt;
      line-height: 1.32;
      color: #4b5563;
    }

    /* Page 2: Clear CTA Band */
    .cta-band {
      background: #0B0F19;
      color: #ffffff;
      border-left: 4px solid #FF4F00;
      border-radius: 4px;
      padding: 13px 18px;
      display: grid;
      grid-template-columns: 1fr 2.55in;
      gap: 16px;
      align-items: center;
      margin-top: 2px;
    }

    .cta-eye {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 6.8pt;
      font-weight: 700;
      letter-spacing: 0.16em;
      color: #FF4F00;
      margin: 0 0 3px;
      text-transform: uppercase;
    }

    .cta-band h3 {
      margin: 0 0 3px;
      font-size: 13pt;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: #ffffff;
    }

    .cta-band p {
      margin: 0;
      font-size: 8.1pt;
      line-height: 1.35;
      color: #cbd5e1;
    }

    .cta-links {
      display: flex;
      flex-direction: column;
      gap: 5px;
      border-left: 1px solid #334155;
      padding-left: 14px;
    }

    .cta-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
    }

    .cta-k {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 6.8pt;
      letter-spacing: 0.10em;
      color: #94a3b8;
      text-transform: uppercase;
    }

    .cta-v {
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 8.2pt;
      font-weight: 700;
      color: #ffffff;
    }

    .cta-v.accent {
      color: #FF4F00;
    }

    /* Footer */
    footer.page-foot {
      margin-top: auto;
      border-top: 1px solid #d1d5db;
      padding-top: 6px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: ui-monospace, "JetBrains Mono", SFMono-Regular, Menlo, monospace;
      font-size: 6.9pt;
      letter-spacing: 0.08em;
      color: #6b7280;
      flex-shrink: 0;
    }

    footer.page-foot .foot-right {
      color: #0B0F19;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <!-- PAGE 1 -->
  <section class="page" data-page="1">
    <header class="masthead">
      <div class="brand-lockup">
        ${EIGENIA_MARK_SVG}
        <span class="brand-word">EIGENIA</span>
        <span class="brand-edition">${escapeHtml(slick.productName)} ${escapeHtml(slick.editionLabel)}</span>
      </div>
      <span class="page-meta">${escapeHtml(slick.domain)} · PRODUCT BRIEF · 01 / 02</span>
    </header>

    <p class="eyebrow">${escapeHtml(slick.eyebrow)}</p>
    <h1>${escapeHtml(slick.headline)}</h1>
    <p class="positioning">${escapeHtml(slick.positioning)}</p>

    <figure class="hero-bezel">
      <div class="bezel-bar">
        <div class="bezel-left">
          <span class="live-dot"></span>
          <span class="bezel-title">${escapeHtml(slick.heroWindowTitle)}</span>
        </div>
        <span class="bezel-domain">demo.eigenia.nl</span>
      </div>
      <div class="hero-frame">
        <img src="${heroDataUri}" alt="${escapeHtml(slick.heroCaption)}" />
      </div>
      <figcaption>${escapeHtml(slick.heroCaption)}</figcaption>
    </figure>

    <p class="eyebrow">WHY TEAMS REPLACE FLAT VPNS &amp; SHARED LOGINS</p>
    <div class="diff-grid">
      ${differentiatorsHtml}
    </div>

    <div class="compliance-strip">
      <p class="eyebrow">COMPLIANCE &amp; AUDIT EVIDENCE ALIGNMENT</p>
      <div class="badges-row">
        ${badgesHtml}
      </div>
    </div>

    <footer class="page-foot">
      <span>Sovereign Single-Tenant OT Privileged Access · Zero Standing Passwords</span>
      <span class="foot-right">${escapeHtml(slick.domain)} · 01 / 02</span>
    </footer>
  </section>

  <!-- PAGE 2 -->
  <section class="page" data-page="2">
    <header class="masthead">
      <div class="brand-lockup">
        ${EIGENIA_MARK_SVG}
        <span class="brand-word">EIGENIA</span>
        <span class="brand-edition">${escapeHtml(slick.productName)} ${escapeHtml(slick.editionLabel)}</span>
      </div>
      <span class="page-meta">${escapeHtml(slick.domain)} · WORKFLOW &amp; DEPLOYMENT · 02 / 02</span>
    </header>

    <p class="eyebrow">HOW IT WORKS · FOUR-BEAT SESSION AIRLOCK</p>
    <h2 class="sec-title">From work-order ticket to physical-safe execution and sealed proof.</h2>
    <div class="how-grid">
      ${howHtml}
    </div>

    <div class="chart-section">
      <p class="eyebrow">TCO &amp; OPERATIONAL ECONOMICS</p>
      <h2 class="sec-title">${escapeHtml(slick.chartTitle)}</h2>
      <p class="chart-subtitle">${escapeHtml(slick.chartSubtitle)}</p>
      <div class="chart-layout">
        <div class="chart-bezel">
          <img src="${chartDataUri}" alt="${escapeHtml(slick.chartTitle)}" />
        </div>
        <div class="metrics-col">
          ${metricsHtml}
        </div>
      </div>
    </div>

    <div class="deploy-section">
      <p class="eyebrow">DEPLOYMENT OPTIONS · YOUR INFRASTRUCTURE, YOUR PERIMETER</p>
      <div class="deploy-grid">
        ${deployHtml}
      </div>
    </div>

    <div class="cta-band">
      <div>
        <p class="cta-eye">START YOUR 30-DAY PILOT OR LIVE SANDBOX TOUR</p>
        <h3>${escapeHtml(slick.ctaHeadline)}</h3>
        <p>${escapeHtml(slick.ctaSub)}</p>
      </div>
      <div class="cta-links">
        <div class="cta-row">
          <span class="cta-k">Live Sandbox</span>
          <span class="cta-v accent">demo.eigenia.nl</span>
        </div>
        <div class="cta-row">
          <span class="cta-k">Direct Sales</span>
          <span class="cta-v">sales@eigenia.nl</span>
        </div>
        <div class="cta-row">
          <span class="cta-k">Product Site</span>
          <span class="cta-v">${escapeHtml(slick.domain)}</span>
        </div>
      </div>
    </div>

    <footer class="page-foot">
      <span>Operational telemetry stays inside your perimeter · sales@eigenia.nl</span>
      <span class="foot-right">${escapeHtml(slick.domain)} · 02 / 02</span>
    </footer>
  </section>
</body>
</html>`;
}
