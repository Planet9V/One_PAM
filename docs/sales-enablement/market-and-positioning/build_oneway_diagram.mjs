#!/usr/bin/env node
/**
 * @file build_oneway_diagram.mjs
 * Renders the 2x Retina (2880x1800) Before / Airlock / Airlock + Eigenia OneWay
 * unidirectional data diode bundle architecture diagram for explainer films & sales decks.
 */

import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const CHARTS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/market-and-positioning/charts";
const OUT_FILE = path.join(CHARTS_DIR, "chart-airlock-oneway-bundle.png");

fs.mkdirSync(CHARTS_DIR, { recursive: true });

function buildDiagramHtml() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1440px;
    height: 900px;
    overflow: hidden;
    background: #090d16;
    color: #f8fafc;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas {
    position: relative;
    width: 1440px;
    height: 900px;
    padding: 40px 48px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background:
      radial-gradient(680px 420px at 84% 78%, rgba(16, 185, 129, 0.12), transparent 65%),
      radial-gradient(640px 420px at 18% 18%, rgba(255, 79, 0, 0.11), transparent 64%),
      linear-gradient(155deg, #090d16 0%, #0d1424 100%);
  }
  .grid-overlay {
    position: absolute;
    inset: 0;
    background-image:
      linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px);
    background-size: 40px 40px;
    pointer-events: none;
  }
  .header {
    position: relative;
    z-index: 2;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    gap: 24px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    padding-bottom: 18px;
  }
  .kicker {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.18em;
    color: #ff7a3d;
    margin-bottom: 6px;
  }
  h1 {
    font-size: 32px;
    font-weight: 800;
    letter-spacing: -0.03em;
    line-height: 1.08;
    color: #ffffff;
    white-space: nowrap;
  }
  .accent { color: #ff5c16; }
  .emerald { color: #34d399; }
  .trust-strip {
    display: flex;
    gap: 8px;
    flex-wrap: nowrap;
    justify-content: flex-end;
  }
  .trust-pill {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 10.5px;
    font-weight: 700;
    padding: 5px 10px;
    border-radius: 999px;
    background: rgba(56, 189, 248, 0.1);
    border: 1px solid rgba(56, 189, 248, 0.3);
    color: #7dd3fc;
    white-space: nowrap;
  }

  .stages {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    gap: 18px;
    margin-top: 14px;
  }
  .stage-row {
    border-radius: 16px;
    padding: 18px 24px;
    background: rgba(15, 23, 42, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.1);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .stage-row.before {
    border-left: 5px solid #ef4444;
    background: rgba(24, 14, 20, 0.72);
  }
  .stage-row.airlock {
    border-left: 5px solid #ff4f00;
    background: rgba(17, 23, 38, 0.84);
  }
  .stage-row.bundle {
    border: 1px solid rgba(16, 185, 129, 0.42);
    border-left: 6px solid #10b981;
    background: linear-gradient(120deg, rgba(16, 185, 129, 0.08) 0%, rgba(15, 23, 42, 0.92) 55%);
    box-shadow: 0 20px 52px rgba(0, 0, 0, 0.45);
  }

  .row-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }
  .row-title-wrap {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .step-tag {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.12em;
    padding: 4px 10px;
    border-radius: 6px;
  }
  .before .step-tag { background: rgba(239, 68, 68, 0.18); color: #fca5a5; }
  .airlock .step-tag { background: rgba(255, 79, 0, 0.18); color: #ff9a6c; }
  .bundle .step-tag { background: rgba(16, 185, 129, 0.2); color: #34d399; }

  .row-title {
    font-size: 19px;
    font-weight: 700;
    color: #ffffff;
    letter-spacing: -0.01em;
  }
  .row-chips {
    display: flex;
    gap: 8px;
  }
  .chip {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 11px;
    font-weight: 600;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.12);
    color: #cbd5e1;
  }
  .before .chip { color: #fecaca; border-color: rgba(239, 68, 68, 0.28); }
  .bundle .chip.good { color: #6ee7b7; border-color: rgba(16, 185, 129, 0.38); background: rgba(16, 185, 129, 0.1); }

  .flow-line {
    display: grid;
    grid-template-columns: 270px 1fr 290px 1fr 270px;
    align-items: center;
    gap: 10px;
  }
  .flow-two {
    display: grid;
    grid-template-columns: 330px 1fr 350px;
    align-items: center;
    gap: 16px;
  }
  .node {
    background: rgba(10, 14, 24, 0.9);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 12px;
    padding: 12px 16px;
  }
  .node.hub-orange {
    border-color: rgba(255, 79, 0, 0.55);
    background: rgba(34, 18, 12, 0.92);
  }
  .node.hub-emerald {
    border-color: rgba(16, 185, 129, 0.55);
    background: rgba(8, 28, 24, 0.94);
  }
  .node-kicker {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.1em;
    color: #94a3b8;
    margin-bottom: 3px;
  }
  .node-title {
    font-size: 15px;
    font-weight: 700;
    color: #ffffff;
  }
  .node-sub {
    font-size: 12px;
    color: #94a3b8;
    margin-top: 2px;
  }

  .pipe {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }
  .pipe-bar {
    width: 100%;
    height: 4px;
    border-radius: 999px;
    position: relative;
  }
  .pipe-bar.danger { background: linear-gradient(90deg, #ef4444, #f87171, #ef4444); }
  .pipe-bar.orange { background: linear-gradient(90deg, rgba(255,79,0,0.45), #ff4f00); }
  .pipe-bar.emerald { background: linear-gradient(90deg, #10b981, #34d399); height: 5px; }
  .pipe-lbl {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-align: center;
    white-space: nowrap;
  }
  .pipe-lbl.danger { color: #f87171; }
  .pipe-lbl.orange { color: #ff8a54; }
  .pipe-lbl.emerald { color: #34d399; }

  .bundle-lanes {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .lane-row {
    display: grid;
    grid-template-columns: 118px 1fr;
    gap: 12px;
    align-items: center;
  }
  .lane-badge {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 10.5px;
    font-weight: 800;
    text-align: center;
    padding: 8px 6px;
    border-radius: 8px;
    letter-spacing: 0.06em;
  }
  .lane-badge.maint {
    background: rgba(255, 79, 0, 0.14);
    border: 1px solid rgba(255, 79, 0, 0.4);
    color: #ff8a54;
  }
  .lane-badge.feed {
    background: rgba(16, 185, 129, 0.16);
    border: 1px solid rgba(16, 185, 129, 0.48);
    color: #34d399;
  }

  .footer-bar {
    position: relative;
    z-index: 2;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-top: 10px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 11.5px;
    color: #94a3b8;
  }
  .footer-bar strong { color: #f8fafc; }
</style>
</head>
<body>
  <div class="canvas">
    <div class="grid-overlay"></div>
    <div class="header">
      <div>
        <div class="kicker">SOVEREIGN OT ARCHITECTURE · BEFORE &amp; AFTER</div>
        <h1>24/7 Monitoring Without <span class="emerald">24/7 Access.</span></h1>
      </div>
      <div class="trust-strip">
        <span class="trust-pill">100% MPL-2.0 Open Code</span>
        <span class="trust-pill">Zero Hidden Proprietary Modules</span>
        <span class="trust-pill">CycloneDX 1.6 SBOM</span>
        <span class="trust-pill">AI Proactive Dep Updates</span>
      </div>
    </div>

    <div class="stages">
      <!-- BEFORE -->
      <div class="stage-row before">
        <div class="row-top">
          <div class="row-title-wrap">
            <span class="step-tag">BEFORE</span>
            <span class="row-title">Legacy VPNs &amp; Proprietary Black-Box PAM</span>
          </div>
          <div class="row-chips">
            <span class="chip">Always-Open Attack Path</span>
            <span class="chip">Hidden Proprietary Code</span>
            <span class="chip">Opaque Patch Cadence</span>
          </div>
        </div>
        <div class="flow-two">
          <div class="node">
            <div class="node-kicker">EXTERNAL / VENDOR NETWORK</div>
            <div class="node-title">24/7 Monitoring &amp; Outside Vendors</div>
            <div class="node-sub">Monitoring demands full remote network entry</div>
          </div>
          <div class="pipe">
            <div class="pipe-lbl danger">◄═══ 24/7 OPEN TWO-WAY TUNNEL (HIGH BLAST RADIUS) ═══►</div>
            <div class="pipe-bar danger"></div>
          </div>
          <div class="node">
            <div class="node-kicker">CRITICAL PLANT &amp; SUBSTATION ZONE</div>
            <div class="node-title">Relays · HMIs · Safety PLCs · Historians</div>
            <div class="node-sub">Standing credentials &amp; exposed remote ports</div>
          </div>
        </div>
      </div>

      <!-- STAGE 1: AIRLOCK ONLY -->
      <div class="stage-row airlock">
        <div class="row-top">
          <div class="row-title-wrap">
            <span class="step-tag">STEP 1 · AIRLOCK</span>
            <span class="row-title">Replace Standing Access With On-Demand Live Glass</span>
          </div>
          <div class="row-chips">
            <span class="chip">Sealed 99% of the Time</span>
            <span class="chip">4-Eyes + Ticket Gate</span>
            <span class="chip">Soft-Freeze Guard</span>
          </div>
        </div>
        <div class="flow-line">
          <div class="node">
            <div class="node-kicker">APPROVED MAINTENANCE</div>
            <div class="node-title">Engineer + Work Order</div>
            <div class="node-sub">Passkey MFA + Peer Approval</div>
          </div>
          <div class="pipe">
            <div class="pipe-lbl orange">OPENS ONLY FOR WINDOW ──►</div>
            <div class="pipe-bar orange"></div>
          </div>
          <div class="node hub-orange">
            <div class="node-kicker">MPL-2.0 CONTROL PLANE</div>
            <div class="node-title">Eigenia Airlock</div>
            <div class="node-sub">Live Glass · Soft-Freeze · Replays</div>
          </div>
          <div class="pipe">
            <div class="pipe-lbl orange">SINGLE-TARGET PROXY ──►</div>
            <div class="pipe-bar orange"></div>
          </div>
          <div class="node">
            <div class="node-kicker">PROTECTED OT ASSET</div>
            <div class="node-title">Substation / PLC / HMI</div>
            <div class="node-sub">Zero Standing Credentials</div>
          </div>
        </div>
      </div>

      <!-- STAGE 2: AIRLOCK + ONEWAY BUNDLE -->
      <div class="stage-row bundle">
        <div class="row-top">
          <div class="row-title-wrap">
            <span class="step-tag">STEP 2 · THE BUNDLE</span>
            <span class="row-title">Eigenia Airlock + <span class="emerald">Eigenia OneWay</span> Data Diode</span>
          </div>
          <div class="row-chips">
            <span class="chip good">24/7 Live Feed Out</span>
            <span class="chip good">0% Standing Access In</span>
            <span class="chip good">Malcolm SOC &amp; 24/7 Support Ready</span>
          </div>
        </div>

        <div class="bundle-lanes">
          <div class="lane-row">
            <div class="lane-badge maint">REPAIR ONLY<br/>(CLOSED)</div>
            <div class="flow-line">
              <div class="node">
                <div class="node-title">On-Demand Engineer</div>
                <div class="node-sub">Opens strictly on scheduled change</div>
              </div>
              <div class="pipe">
                <div class="pipe-lbl orange">4-EYES + GLASS ──►</div>
                <div class="pipe-bar orange"></div>
              </div>
              <div class="node hub-orange">
                <div class="node-title">Eigenia Airlock</div>
                <div class="node-sub">Soft-Freeze · Zero Standing</div>
              </div>
              <div class="pipe">
                <div class="pipe-lbl orange">SCOPED SESSION ──►</div>
                <div class="pipe-bar orange"></div>
              </div>
              <div class="node">
                <div class="node-title">OT Assets &amp; Controllers</div>
                <div class="node-sub">Reseals cleanly on exit</div>
              </div>
            </div>
          </div>

          <div class="lane-row">
            <div class="lane-badge feed">24/7 FEED<br/>(OUT ONLY)</div>
            <div class="flow-line">
              <div class="node">
                <div class="node-title">Plant Telemetry &amp; Alarms</div>
                <div class="node-sub">Historians, syslog, OPC-UA, spans</div>
              </div>
              <div class="pipe">
                <div class="pipe-lbl emerald">ONE-WAY OUTBOUND &gt;&gt;&gt;</div>
                <div class="pipe-bar emerald"></div>
              </div>
              <div class="node hub-emerald">
                <div class="node-kicker">UNIDIRECTIONAL DATA DIODE</div>
                <div class="node-title">Eigenia OneWay</div>
                <div class="node-sub">Zero Return Path Back Into OT</div>
              </div>
              <div class="pipe">
                <div class="pipe-lbl emerald">&gt;&gt;&gt; ✕ NO RETURN PATH</div>
                <div class="pipe-bar emerald"></div>
              </div>
              <div class="node">
                <div class="node-title">24/7 Support &amp; Malcolm SOC</div>
                <div class="node-sub">Full 24/7 visibility, zero entry</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="footer-bar">
      <span><strong>EIGENIA AIRLOCK + EIGENIA ONEWAY BUNDLE</strong> · Docker · 2× Pi 5 Rack (~$1K HA) · Redundant Server ($7K+) · Your Cloud · Dedicated Cloud</span>
      <span><strong>100% MPL-2.0 Open Code</strong> · Full SBOM Transparency</span>
    </div>
  </div>
</body>
</html>`;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    await page.setContent(buildDiagramHtml(), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(100);
    const overflow = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
      sh: document.documentElement.scrollHeight,
      ch: document.documentElement.clientHeight,
    }));
    if (overflow.sw > overflow.cw || overflow.sh > overflow.ch) {
      throw new Error(`Overflow in OneWay diagram: ${JSON.stringify(overflow)}`);
    }
    await page.screenshot({ path: OUT_FILE });
    const bytes = fs.statSync(OUT_FILE).size;
    console.log(`Rendered ${OUT_FILE} (2880x1800, ${(bytes / 1024).toFixed(1)} KB, 0 overflow)`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
