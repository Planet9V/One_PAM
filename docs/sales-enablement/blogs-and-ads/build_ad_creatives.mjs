import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const BASE_DIR = path.dirname(new URL(import.meta.url).pathname);
const SCREENSHOTS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/screenshots";
const NANO_STILLS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/videos/nano-banana-stills";
const OUT_DIR = path.join(BASE_DIR, "creatives");

fs.mkdirSync(OUT_DIR, { recursive: true });

function loadDataUri(filename) {
  const candidates = [
    path.join(SCREENSHOTS_DIR, filename),
    path.join(NANO_STILLS_DIR, filename),
  ];
  const fullPath = candidates.find((p) => fs.existsSync(p));
  if (!fullPath) {
    throw new Error(`Missing required visual asset "${filename}". Checked: ${candidates.join(", ")}`);
  }
  const b64 = fs.readFileSync(fullPath).toString("base64");
  return `data:image/png;base64,${b64}`;
}

const SHOTS = {
  siteCore: loadDataUri("site-airlock-hero.png"),
  siteGrid: loadDataUri("site-grid-hero.png"),
  siteFactory: loadDataUri("site-factory-hero.png"),
  siteWater: loadDataUri("site-water-hero.png"),
  liveActive: loadDataUri("airlock-live-glass-active.png"),
  liveFrozen: loadDataUri("airlock-live-glass-frozen.png"),
  homeClosed: loadDataUri("airlock-5-room-home.png"),
  evidenceBinder: loadDataUri("airlock-evidence-binder.png"),
  accessMap: loadDataUri("airlock-access-map.png"),
};

const CAMPAIGNS = [
  {
    slug: "core",
    vertical: "EIGENIA AIRLOCK CORE",
    accent: "#FF4F00",
    accentSoft: "rgba(255, 79, 0, 0.16)",
    badge: "POST-$25B CYBERARK ELA ESCAPE",
    headline: "Escape the $1.46M Legacy PAM Tax.",
    subhead:
      "Own your OT & IT access plane on one Linux host. Live Glass oversight, Soft-Freeze protection, zero seat fees.",
    stats: [
      { label: "5-YR TCO", value: "$214K vs $1.46M" },
      { label: "SAVINGS", value: "85% Freed" },
      { label: "STARTER", value: "$10K + $800/mo" },
    ],
    cta: "Try Live Glass · demo.eigenia.nl",
    domain: "airlock.eigenia.nl",
    heroBg: loadDataUri("airlock-core-hero.png"),
    linkedinShot: SHOTS.siteCore,
    linkedinBezelLabel: "airlock.eigenia.nl/solutions · Sovereign Control",
    linkedinObjPos: "center top",
    squareShot: SHOTS.liveFrozen,
    squareBezelLabel: "Live Glass · Soft-Freeze Armed (No Hard Kill)",
    squareObjPos: "center top",
  },
  {
    slug: "grid",
    vertical: "EIGENIA AIRLOCK GRID",
    accent: "#FF4F00",
    accentSoft: "rgba(255, 79, 0, 0.16)",
    badge: "NERC CIP-003 / 005 / 010 / 015",
    headline: "Zero-Standing Substation Access. Zero Bricked Relays.",
    subhead:
      "Outbound-only substation tunnels, 4-eyes approval, and Soft-Freeze that pauses unsafe input without dropping live relays.",
    stats: [
      { label: "INBOUND PORTS", value: "0 Open" },
      { label: "AUDIT EXPORT", value: "1-Click CIP" },
      { label: "CO-OP TIER", value: "$800/mo" },
    ],
    cta: "Launch Grid Demo · grid.eigenia.nl",
    domain: "grid.eigenia.nl",
    heroBg: loadDataUri("airlock-grid-hero.png"),
    linkedinShot: SHOTS.siteGrid,
    linkedinBezelLabel: "grid.eigenia.nl · Electric Co-Ops & G&Ts",
    linkedinObjPos: "center top",
    squareShot: SHOTS.accessMap,
    squareBezelLabel: "Choke-Point Access Map · Standing Access: 0",
    squareObjPos: "center top",
  },
  {
    slug: "factory",
    vertical: "EIGENIA AIRLOCK FACTORY",
    accent: "#FF4F00",
    accentSoft: "rgba(255, 79, 0, 0.16)",
    badge: "IEC 62443 · NIS2 · ZERO VPN",
    headline: "Kill Flat Vendor VPNs. Guard Every Line PLC.",
    subhead:
      "Give machine builders one browser machine with a ticking timer, inline firmware malware scanning, and 10-min Claroty/Dragos sync.",
    stats: [
      { label: "VENDOR VIEW", value: "1 Machine Only" },
      { label: "SAFETY SIS", value: "Read-Only Lock" },
      { label: "PLANT DMZ", value: "$800/mo" },
    ],
    cta: "See Factory Airlock · factory.eigenia.nl",
    domain: "factory.eigenia.nl",
    heroBg: loadDataUri("airlock-factory-hero.png"),
    linkedinShot: SHOTS.siteFactory,
    linkedinBezelLabel: "factory.eigenia.nl · Purdue L0–L4 Defense",
    linkedinObjPos: "center top",
    squareShot: SHOTS.evidenceBinder,
    squareBezelLabel: "Evidence Binder · NIS2 & IEC 62443 Audit Proof",
    squareObjPos: "center top",
  },
  {
    slug: "water",
    vertical: "EIGENIA AIRLOCK WATER",
    accent: "#10B981",
    accentSoft: "rgba(16, 185, 129, 0.16)",
    badge: "AWIA §1433 · EPA CYB-4 READY",
    headline: "Clearwell & Lift-Station Safety on a Municipal Budget.",
    subhead:
      "4-eyes chemical dosing gates, zero-inbound cellular RTU tunnels, and Live Glass Soft-Freeze for treatment plant HMIs.",
    stats: [
      { label: "DOSING GATE", value: "4-Eyes + Hold" },
      { label: "CELLULAR RTU", value: "0 Exposed IPs" },
      { label: "MUNICIPAL", value: "$800/mo" },
    ],
    cta: "Test Clearwell Demo · water.eigenia.nl",
    domain: "water.eigenia.nl",
    heroBg: loadDataUri("airlock-water-hero.png"),
    linkedinShot: SHOTS.liveActive,
    linkedinBezelLabel: "Live Glass · Water Plant Clearwell Active",
    linkedinObjPos: "center top",
    squareShot: SHOTS.siteWater,
    squareBezelLabel: "water.eigenia.nl · Municipal Water & Wastewater",
    squareObjPos: "center top",
  },
];

function buildLinkedinHtml(c) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 628px;
    overflow: hidden;
    background: #0B0F19;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #F8FAFC;
  }
  .canvas {
    position: relative;
    width: 1200px;
    height: 628px;
    padding: 38px 42px;
    display: grid;
    grid-template-columns: 492px 1fr;
    gap: 32px;
    align-items: center;
    background:
      radial-gradient(640px 440px at 82% 28%, ${c.accentSoft}, transparent 68%),
      radial-gradient(520px 380px at 14% 92%, rgba(16, 185, 129, 0.08), transparent 65%),
      linear-gradient(135deg, #0B0F19 0%, #0F172A 100%);
  }
  .hero-bg {
    position: absolute;
    inset: 0;
    background: url('${c.heroBg}') center / cover no-repeat;
    opacity: 0.34;
    filter: saturate(1.06) contrast(1.04);
    z-index: 0;
    pointer-events: none;
  }
  .hero-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(100deg, rgba(11, 15, 25, 0.92) 0%, rgba(11, 15, 25, 0.78) 50%, rgba(11, 15, 25, 0.58) 100%);
    z-index: 1;
    pointer-events: none;
  }
  .grid-overlay {
    position: absolute;
    inset: 0;
    z-index: 1;
    background-image:
      linear-gradient(rgba(255,255,255,0.028) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px);
    background-size: 40px 40px;
    pointer-events: none;
  }
  .left {
    position: relative;
    z-index: 2;
    display: flex;
    flex-direction: column;
    height: 100%;
    justify-content: space-between;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .brand-mark {
    width: 28px;
    height: 28px;
    border-radius: 7px;
    background: #FF4F00;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 800;
    font-size: 14px;
    color: #FFFFFF;
    box-shadow: 0 6px 18px rgba(255, 79, 0, 0.35);
  }
  .brand-name {
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.14em;
    color: #E2E8F0;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    align-self: flex-start;
    margin-top: 18px;
    padding: 6px 12px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.14);
    font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.07em;
    color: ${c.accent === "#10B981" ? "#34D399" : "#FF7838"};
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: ${c.accent};
    box-shadow: 0 0 10px ${c.accent};
  }
  h1 {
    margin-top: 14px;
    font-size: 38px;
    line-height: 1.09;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: #FFFFFF;
  }
  .sub {
    margin-top: 14px;
    font-size: 15.5px;
    line-height: 1.48;
    color: #CBD5E1;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    margin-top: 22px;
  }
  .stat {
    background: rgba(15, 23, 42, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 10px;
    padding: 10px 12px;
  }
  .stat-lbl {
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 9.5px;
    letter-spacing: 0.08em;
    color: #94A3B8;
  }
  .stat-val {
    margin-top: 4px;
    font-size: 14.5px;
    font-weight: 700;
    color: #FFFFFF;
  }
  .footer {
    margin-top: 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }
  .cta {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    background: #FF4F00;
    color: #FFFFFF;
    font-weight: 700;
    font-size: 14px;
    padding: 12px 18px;
    border-radius: 10px;
    box-shadow: 0 10px 26px rgba(255, 79, 0, 0.34);
  }
  .domain {
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 12px;
    color: #94A3B8;
  }
  .right {
    position: relative;
    z-index: 2;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .bezel {
    width: 100%;
    border-radius: 16px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(255, 255, 255, 0.16);
    box-shadow:
      0 30px 70px rgba(0, 0, 0, 0.65),
      inset 0 1px 0 rgba(255, 255, 255, 0.14);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .bezel-bar {
    height: 36px;
    padding: 0 14px;
    background: rgba(11, 15, 25, 0.94);
    border-bottom: 1px solid rgba(255, 255, 255, 0.09);
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
  }
  .lights {
    display: flex;
    gap: 6px;
  }
  .lights span {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.18);
  }
  .lights span:first-child { background: #FF5F56; }
  .lights span:nth-child(2) { background: #FFBD2E; }
  .lights span:nth-child(3) { background: #27C93F; }
  .bezel-title {
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 10.5px;
    color: #94A3B8;
  }
  .bezel-live {
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 10px;
    font-weight: 700;
    color: #10B981;
    background: rgba(16, 185, 129, 0.12);
    border: 1px solid rgba(16, 185, 129, 0.35);
    padding: 2px 8px;
    border-radius: 999px;
  }
  .shot-wrap {
    width: 100%;
    aspect-ratio: 16 / 10;
    position: relative;
    overflow: hidden;
    background: #090C14;
  }
  .shot-wrap img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: ${c.linkedinObjPos};
    display: block;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="hero-bg"></div>
    <div class="hero-scrim"></div>
    <div class="grid-overlay"></div>
    <div class="left">
      <div>
        <div class="brand-row">
          <div class="brand-mark">A</div>
          <div class="brand-name">${c.vertical}</div>
        </div>
        <div class="badge"><span class="dot"></span>${c.badge}</div>
        <h1>${c.headline}</h1>
        <p class="sub">${c.subhead}</p>
        <div class="stats">
          ${c.stats
            .map(
              (s) => `
            <div class="stat">
              <div class="stat-lbl">${s.label}</div>
              <div class="stat-val">${s.value}</div>
            </div>`
            )
            .join("")}
        </div>
      </div>
      <div class="footer">
        <div class="cta">${c.cta} &rarr;</div>
        <div class="domain">${c.domain}</div>
      </div>
    </div>
    <div class="right">
      <div class="bezel">
        <div class="bezel-bar">
          <div class="lights"><span></span><span></span><span></span></div>
          <div class="bezel-title">${c.linkedinBezelLabel}</div>
          <div class="bezel-live">LIVE UI</div>
        </div>
        <div class="shot-wrap">
          <img src="${c.linkedinShot}" alt="${c.vertical}" />
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function buildSquareHtml(c) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1080px;
    height: 1080px;
    overflow: hidden;
    background: #0B0F19;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #F8FAFC;
  }
  .canvas {
    position: relative;
    width: 1080px;
    height: 1080px;
    padding: 48px 52px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background:
      radial-gradient(720px 480px at 78% 72%, ${c.accentSoft}, transparent 68%),
      radial-gradient(540px 420px at 16% 18%, rgba(16, 185, 129, 0.08), transparent 64%),
      linear-gradient(160deg, #0B0F19 0%, #0F172A 100%);
  }
  .hero-bg {
    position: absolute;
    inset: 0;
    background: url('${c.heroBg}') center / cover no-repeat;
    opacity: 0.34;
    filter: saturate(1.06) contrast(1.04);
    z-index: 0;
    pointer-events: none;
  }
  .hero-scrim {
    position: absolute;
    inset: 0;
    background: linear-gradient(180deg, rgba(11, 15, 25, 0.90) 0%, rgba(11, 15, 25, 0.74) 52%, rgba(11, 15, 25, 0.86) 100%);
    z-index: 1;
    pointer-events: none;
  }
  .grid-overlay {
    position: absolute;
    inset: 0;
    z-index: 1;
    background-image:
      linear-gradient(rgba(255,255,255,0.028) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px);
    background-size: 42px 42px;
    pointer-events: none;
  }
  .top {
    position: relative;
    z-index: 2;
  }
  .hdr-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .brand-row {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .brand-mark {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    background: #FF4F00;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 800;
    font-size: 16px;
    color: #FFFFFF;
    box-shadow: 0 8px 20px rgba(255, 79, 0, 0.36);
  }
  .brand-name {
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: 0.14em;
    color: #E2E8F0;
  }
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 7px 14px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.14);
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: ${c.accent === "#10B981" ? "#34D399" : "#FF7838"};
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: ${c.accent};
    box-shadow: 0 0 10px ${c.accent};
  }
  h1 {
    margin-top: 24px;
    font-size: 50px;
    line-height: 1.07;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: #FFFFFF;
    max-width: 960px;
  }
  .sub {
    margin-top: 14px;
    font-size: 19px;
    line-height: 1.45;
    color: #CBD5E1;
    max-width: 920px;
  }
  .bezel {
    position: relative;
    z-index: 2;
    margin: 20px auto 0;
    width: 816px;
    border-radius: 18px;
    background: rgba(15, 23, 42, 0.9);
    border: 1px solid rgba(255, 255, 255, 0.17);
    box-shadow:
      0 32px 72px rgba(0, 0, 0, 0.68),
      inset 0 1px 0 rgba(255, 255, 255, 0.15);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .bezel-bar {
    height: 38px;
    padding: 0 16px;
    background: rgba(11, 15, 25, 0.95);
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
  }
  .lights {
    display: flex;
    gap: 7px;
  }
  .lights span {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }
  .lights span:first-child { background: #FF5F56; }
  .lights span:nth-child(2) { background: #FFBD2E; }
  .lights span:nth-child(3) { background: #27C93F; }
  .bezel-title {
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 12px;
    color: #94A3B8;
  }
  .bezel-live {
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 11px;
    font-weight: 700;
    color: #10B981;
    background: rgba(16, 185, 129, 0.12);
    border: 1px solid rgba(16, 185, 129, 0.36);
    padding: 3px 10px;
    border-radius: 999px;
  }
  .shot-wrap {
    width: 100%;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    background: #090C14;
  }
  .shot-wrap img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: ${c.squareObjPos};
    display: block;
  }
  .bottom {
    position: relative;
    z-index: 2;
    margin-top: 24px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
  }
  .stats {
    display: flex;
    gap: 14px;
  }
  .stat {
    background: rgba(15, 23, 42, 0.84);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 12px;
    padding: 11px 16px;
    min-width: 162px;
  }
  .stat-lbl {
    font-family: "JetBrains Mono", ui-monospace, monospace;
    font-size: 10.5px;
    letter-spacing: 0.08em;
    color: #94A3B8;
  }
  .stat-val {
    margin-top: 4px;
    font-size: 16.5px;
    font-weight: 700;
    color: #FFFFFF;
  }
  .cta {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    background: #FF4F00;
    color: #FFFFFF;
    font-weight: 700;
    font-size: 16px;
    padding: 16px 24px;
    border-radius: 12px;
    box-shadow: 0 12px 30px rgba(255, 79, 0, 0.36);
    white-space: nowrap;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="hero-bg"></div>
    <div class="hero-scrim"></div>
    <div class="grid-overlay"></div>
    <div class="top">
      <div class="hdr-row">
        <div class="brand-row">
          <div class="brand-mark">A</div>
          <div class="brand-name">${c.vertical}</div>
        </div>
        <div class="badge"><span class="dot"></span>${c.badge}</div>
      </div>
      <h1>${c.headline}</h1>
      <p class="sub">${c.subhead}</p>
    </div>

    <div class="bezel">
      <div class="bezel-bar">
        <div class="lights"><span></span><span></span><span></span></div>
        <div class="bezel-title">${c.squareBezelLabel}</div>
        <div class="bezel-live">LIVE UI</div>
      </div>
      <div class="shot-wrap">
        <img src="${c.squareShot}" alt="${c.vertical}" />
      </div>
    </div>

    <div class="bottom">
      <div class="stats">
        ${c.stats
          .map(
            (s) => `
          <div class="stat">
            <div class="stat-lbl">${s.label}</div>
            <div class="stat-val">${s.value}</div>
          </div>`
          )
          .join("")}
      </div>
      <div class="cta">${c.cta} &rarr;</div>
    </div>
  </div>
</body>
</html>`;
}

async function renderBanner(browser, html, width, height, outFile) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);

  const overflow = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    scrollH: document.documentElement.scrollHeight,
    clientH: document.documentElement.clientHeight,
  }));
  if (overflow.scrollW > overflow.clientW || overflow.scrollH > overflow.clientH) {
    throw new Error(`Overflow in ${outFile}: ${JSON.stringify(overflow)}`);
  }

  const outPath = path.join(OUT_DIR, outFile);
  await page.screenshot({ path: outPath, type: "png" });
  await ctx.close();
  const bytes = fs.statSync(outPath).size;
  console.log(`Rendered ${outFile} (${width}x${height}, ${(bytes / 1024).toFixed(1)} KB)`);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    for (const c of CAMPAIGNS) {
      await renderBanner(
        browser,
        buildLinkedinHtml(c),
        1200,
        628,
        `ad-${c.slug}-linkedin-1200x628.png`
      );
      await renderBanner(
        browser,
        buildSquareHtml(c),
        1080,
        1080,
        `ad-${c.slug}-square-1080x1080.png`
      );
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
