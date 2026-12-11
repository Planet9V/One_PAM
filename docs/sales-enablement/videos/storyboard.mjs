/**
 * @file storyboard.mjs
 * Keynote-style 1920x1080 HTML/CSS scene & lower-third overlay generator
 * for Eigenia Airlock sales-enablement explainer videos.
 */

import fs from "node:fs";
import path from "node:path";

const SCREENSHOTS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/screenshots";
const CHARTS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/market-and-positioning/charts";
const NANO_STILLS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/videos/nano-banana-stills";

/**
 * Load a PNG file from screenshots, charts, or Nano Banana stills directory as a base64 data URI.
 * Throws a descriptive error if the asset is missing.
 */
export function loadAssetDataUri(filename) {
  const candidates = [
    path.join(SCREENSHOTS_DIR, filename),
    path.join(CHARTS_DIR, filename),
    path.join(NANO_STILLS_DIR, filename),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const b64 = fs.readFileSync(p).toString("base64");
      return `data:image/png;base64,${b64}`;
    }
  }
  throw new Error(`Missing visual asset "${filename}". Checked:\n  - ${candidates.join("\n  - ")}`);
}

function esc(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderWindowBezel(imgUri, title, badgeText = "", badgeTone = "orange", maxH = "640px") {
  const badgeColor =
    badgeTone === "emerald"
      ? "background: rgba(16,185,129,0.16); color: #34d399; border: 1px solid rgba(16,185,129,0.45);"
      : badgeTone === "cyan"
      ? "background: rgba(56,189,248,0.16); color: #38bdf8; border: 1px solid rgba(56,189,248,0.45);"
      : "background: rgba(255,79,0,0.18); color: #ff7a3d; border: 1px solid rgba(255,79,0,0.5);";

  return `
    <div class="bezel">
      <div class="bezel-bar">
        <div class="dots">
          <span class="dot r"></span><span class="dot y"></span><span class="dot g"></span>
        </div>
        <div class="bezel-title">${esc(title)}</div>
        ${badgeText ? `<div class="bezel-pill" style="${badgeColor}">${esc(badgeText)}</div>` : `<div style="width:60px;"></div>`}
      </div>
      <div class="bezel-body">
        <img src="${imgUri}" alt="${esc(title)}" style="max-height:${maxH};" />
      </div>
    </div>
  `;
}

function renderSceneBody(scene) {
  switch (scene.layout) {
    case "hero_split": {
      const heroImg = loadAssetDataUri(scene.image);
      const metricsHtml = (scene.metrics || [])
        .map(
          (m) => `
          <div class="metric-card">
            <div class="metric-val">${esc(m.value)}</div>
            <div class="metric-lbl">${esc(m.label)}</div>
          </div>`
        )
        .join("");

      return `
        <div class="grid-hero">
          <div class="hero-left">
            <div class="eyebrow-pill">${esc(scene.eyebrow)}</div>
            <h1 class="hero-title">${scene.headlineHtml}</h1>
            <p class="hero-sub">${esc(scene.subhead)}</p>
            <div class="metrics-row">${metricsHtml}</div>
          </div>
          <div class="hero-right">
            ${renderWindowBezel(heroImg, scene.imageLabel || "eigenia.nl", scene.imageBadge || "LIVE PLATFORM", "orange", "580px")}
          </div>
        </div>
      `;
    }

    case "contrast_chart": {
      const chartImg = loadAssetDataUri(scene.image);
      const oldItems = (scene.oldPoints || []).map((p) => `<li>${esc(p)}</li>`).join("");
      const newItems = (scene.newPoints || []).map((p) => `<li>${esc(p)}</li>`).join("");
      return `
        <div class="section-head">
          <div class="eyebrow-pill">${esc(scene.eyebrow)}</div>
          <h2 class="slide-title">${scene.headlineHtml}</h2>
        </div>
        <div class="grid-contrast">
          <div class="contrast-stack">
            <div class="glass-card bad">
              <div class="card-kicker bad">${esc(scene.oldTitle || "LEGACY IT PAM & VPNS")}</div>
              <ul>${oldItems}</ul>
            </div>
            <div class="glass-card good">
              <div class="card-kicker good">${esc(scene.newTitle || "EIGENIA AIRLOCK")}</div>
              <ul>${newItems}</ul>
            </div>
          </div>
          <div class="chart-stage">
            ${renderWindowBezel(chartImg, scene.imageLabel || "5-Year Economics", scene.imageBadge || "TCO ANALYSIS", "emerald", "580px")}
          </div>
        </div>
      `;
    }

    case "bezel_showcase": {
      const mainImg = loadAssetDataUri(scene.image);
      const calloutsHtml = (scene.callouts || [])
        .map(
          (c, idx) => `
          <div class="callout-card">
            <div class="callout-num">0${idx + 1}</div>
            <div>
              <div class="callout-title">${esc(c.title)}</div>
              <div class="callout-desc">${esc(c.desc)}</div>
            </div>
          </div>`
        )
        .join("");

      return `
        <div class="section-head">
          <div class="eyebrow-pill">${esc(scene.eyebrow)}</div>
          <h2 class="slide-title">${scene.headlineHtml}</h2>
        </div>
        <div class="grid-showcase">
          <div class="showcase-main">
            ${renderWindowBezel(mainImg, scene.imageLabel || "Eigenia Airlock", scene.imageBadge || "LIVE UI", scene.badgeTone || "orange", "610px")}
          </div>
          <div class="showcase-side">${calloutsHtml}</div>
        </div>
      `;
    }

    case "dual_bezel": {
      const leftImg = loadAssetDataUri(scene.leftImage);
      const rightImg = loadAssetDataUri(scene.rightImage);
      return `
        <div class="section-head">
          <div class="eyebrow-pill">${esc(scene.eyebrow)}</div>
          <h2 class="slide-title">${scene.headlineHtml}</h2>
        </div>
        <div class="grid-dual">
          <div class="dual-col">
            ${renderWindowBezel(leftImg, scene.leftLabel, scene.leftBadge, scene.leftTone || "cyan", "500px")}
            <div class="dual-caption">${esc(scene.leftCaption)}</div>
          </div>
          <div class="dual-arrow">→</div>
          <div class="dual-col">
            ${renderWindowBezel(rightImg, scene.rightLabel, scene.rightBadge, scene.rightTone || "orange", "500px")}
            <div class="dual-caption">${esc(scene.rightCaption)}</div>
          </div>
        </div>
      `;
    }

    case "compliance_velocity": {
      const leftImg = loadAssetDataUri(scene.leftImage);
      const rightImg = loadAssetDataUri(scene.rightImage);
      const badges = (scene.badges || [])
        .map((b) => `<span class="comp-badge">${esc(b)}</span>`)
        .join("");
      return `
        <div class="section-head">
          <div class="eyebrow-pill">${esc(scene.eyebrow)}</div>
          <h2 class="slide-title">${scene.headlineHtml}</h2>
        </div>
        <div class="badge-strip">${badges}</div>
        <div class="grid-two-even">
          <div>
            ${renderWindowBezel(leftImg, scene.leftLabel, scene.leftBadge || "AUDIT READY", "emerald", "490px")}
          </div>
          <div>
            ${renderWindowBezel(rightImg, scene.rightLabel, scene.rightBadge || "VELOCITY", "cyan", "490px")}
          </div>
        </div>
      `;
    }

    case "cta_finale": {
      const pillars = (scene.pillars || [])
        .map((p) => `<div class="deploy-pill">${esc(p)}</div>`)
        .join("");
      return `
        <div class="finale-wrap">
          <div class="eyebrow-pill">${esc(scene.eyebrow)}</div>
          <h1 class="finale-title">${scene.headlineHtml}</h1>
          <p class="finale-sub">${esc(scene.subhead)}</p>
          <div class="finale-price-box">
            <div class="price-main">${esc(scene.priceMain || "$10,000 Setup  +  $800 / mo")}</div>
            <div class="price-sub">${esc(scene.priceSub || "Flat transparent licensing · Sovereign on-prem or private cloud")}</div>
          </div>
          <div class="deploy-row">${pillars}</div>
          <div class="cta-row">
            <div class="cta-btn primary">${esc(scene.ctaPrimary || "demo.eigenia.nl")}</div>
            <div class="cta-btn secondary">${esc(scene.ctaSecondary || "sales@eigenia.nl")}</div>
          </div>
        </div>
      `;
    }

    default:
      throw new Error(`Unknown scene layout: ${scene.layout}`);
  }
}

/**
 * Generates full 1920x1080 HTML for the Keynote visual canvas.
 * When `options.transparentBg` is true, renders a transparent stage + obsidian scrim
 * so a looping 1080p Gemini Omni Flash motion clip can play seamlessly underneath.
 */
export function buildSceneCanvasHtml(videoMeta, scene, options = {}) {
  const { transparentBg = false } = options;
  const bgUri = !transparentBg && scene.bgImage ? loadAssetDataUri(scene.bgImage) : null;
  const scrimClass = scene.layout === "cta_finale" ? "scrim-finale" : "scrim-hero";
  const heroScrimCss = transparentBg
    ? `background:
      linear-gradient(102deg, rgba(7, 11, 20, 0.88) 0%, rgba(7, 11, 20, 0.68) 50%, rgba(7, 11, 20, 0.46) 100%),
      radial-gradient(960px 640px at 85% 20%, rgba(255, 79, 0, 0.12), transparent 65%);`
    : `background:
      linear-gradient(102deg, rgba(7, 11, 20, 0.92) 0%, rgba(7, 11, 20, 0.74) 48%, rgba(7, 11, 20, 0.52) 100%),
      radial-gradient(960px 640px at 85% 20%, rgba(255, 79, 0, 0.12), transparent 65%);`;
  const finaleScrimCss = transparentBg
    ? `background: radial-gradient(ellipse at center, rgba(7, 11, 20, 0.68) 0%, rgba(7, 11, 20, 0.86) 85%);`
    : `background: radial-gradient(ellipse at center, rgba(7, 11, 20, 0.72) 0%, rgba(7, 11, 20, 0.90) 82%);`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1920px;
    height: 1080px;
    overflow: hidden;
    background: ${transparentBg ? "transparent" : "#070b14"};
    color: #f8fafc;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .stage {
    position: relative;
    width: 1920px;
    height: 1080px;
    padding: 96px 84px 150px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    background: ${transparentBg
      ? "transparent"
      : `radial-gradient(1100px 680px at 14% 12%, rgba(255, 79, 0, 0.16), transparent 60%),
      radial-gradient(960px 640px at 88% 82%, rgba(16, 185, 129, 0.14), transparent 62%),
      radial-gradient(800px 520px at 58% 18%, rgba(56, 189, 248, 0.10), transparent 60%),
      linear-gradient(160deg, #070b14 0%, #0b1120 55%, #070b14 100%)`};
  }
  .cinema-bg {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: center;
    opacity: 0.44;
    filter: saturate(1.08) contrast(1.04);
    z-index: 0;
    pointer-events: none;
  }
  .cinema-scrim {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
  }
  .cinema-scrim.scrim-hero {
    ${heroScrimCss}
  }
  .cinema-scrim.scrim-finale {
    ${finaleScrimCss}
  }
  .grid-overlay {
    position: absolute;
    inset: 0;
    z-index: 1;
    background-image:
      linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px);
    background-size: 64px 64px;
    mask-image: radial-gradient(ellipse at center, black 40%, transparent 88%);
    pointer-events: none;
  }
  .content {
    position: relative;
    z-index: 2;
    width: 100%;
  }
  .eyebrow-pill {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: #ff7a3d;
    background: rgba(255, 79, 0, 0.12);
    border: 1px solid rgba(255, 79, 0, 0.35);
    padding: 8px 18px;
    border-radius: 999px;
    margin-bottom: 20px;
  }
  .accent { color: #ff5c16; }
  .emerald { color: #34d399; }
  .cyan { color: #38bdf8; }

  .hero-title {
    font-size: 62px;
    font-weight: 800;
    line-height: 1.08;
    letter-spacing: -0.03em;
    margin-bottom: 20px;
    color: #ffffff;
  }
  .hero-sub {
    font-size: 25px;
    line-height: 1.42;
    color: #cbd5e1;
    max-width: 660px;
    margin-bottom: 32px;
  }
  .slide-title {
    font-size: 46px;
    font-weight: 800;
    line-height: 1.12;
    letter-spacing: -0.025em;
    color: #ffffff;
    margin-bottom: 22px;
  }
  .section-head { margin-bottom: 14px; }

  .grid-hero {
    display: grid;
    grid-template-columns: 0.92fr 1.08fr;
    gap: 52px;
    align-items: center;
  }
  .metrics-row {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
  }
  .metric-card {
    background: rgba(17, 24, 39, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-top: 3px solid #ff4f00;
    border-radius: 14px;
    padding: 18px 20px;
  }
  .metric-val {
    font-size: 26px;
    font-weight: 800;
    color: #ffffff;
    margin-bottom: 4px;
  }
  .metric-lbl {
    font-size: 14px;
    color: #94a3b8;
    font-weight: 500;
  }

  .bezel {
    background: rgba(15, 23, 42, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 18px;
    overflow: hidden;
    box-shadow: 0 32px 80px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255,255,255,0.06) inset;
  }
  .bezel-bar {
    height: 44px;
    padding: 0 18px;
    background: rgba(11, 15, 25, 0.95);
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .dots { display: flex; gap: 8px; }
  .dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
  .dot.r { background: #ef4444; }
  .dot.y { background: #f59e0b; }
  .dot.g { background: #10b981; }
  .bezel-title {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 14px;
    color: #94a3b8;
  }
  .bezel-pill {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 12px;
    font-weight: 700;
    padding: 4px 10px;
    border-radius: 999px;
    letter-spacing: 0.08em;
  }
  .bezel-body {
    background: #090d16;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 8px;
  }
  .bezel-body img {
    width: 100%;
    height: auto;
    object-fit: contain;
    border-radius: 8px;
    display: block;
  }

  .grid-contrast {
    display: grid;
    grid-template-columns: 0.85fr 1.15fr;
    gap: 40px;
    align-items: center;
  }
  .contrast-stack {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .glass-card {
    background: rgba(17, 24, 39, 0.82);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 16px;
    padding: 24px 28px;
  }
  .glass-card.bad { border-left: 5px solid #ef4444; }
  .glass-card.good { border-left: 5px solid #10b981; }
  .card-kicker {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.14em;
    margin-bottom: 12px;
  }
  .card-kicker.bad { color: #f87171; }
  .card-kicker.good { color: #34d399; }
  .glass-card ul { list-style: none; display: flex; flex-direction: column; gap: 10px; }
  .glass-card li {
    font-size: 21px;
    line-height: 1.38;
    color: #e2e8f0;
    padding-left: 22px;
    position: relative;
  }
  .glass-card.bad li::before { content: "×"; position: absolute; left: 0; color: #f87171; font-weight: 800; }
  .glass-card.good li::before { content: "✓"; position: absolute; left: 0; color: #34d399; font-weight: 800; }

  .grid-showcase {
    display: grid;
    grid-template-columns: 1.32fr 0.68fr;
    gap: 36px;
    align-items: center;
  }
  .showcase-side {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  .callout-card {
    background: rgba(17, 24, 39, 0.84);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 16px;
    padding: 20px 22px;
    display: grid;
    grid-template-columns: 44px 1fr;
    gap: 16px;
    align-items: start;
  }
  .callout-num {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    background: rgba(255, 79, 0, 0.16);
    border: 1px solid rgba(255, 79, 0, 0.45);
    color: #ff7a3d;
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 16px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .callout-title { font-size: 20px; font-weight: 700; color: #ffffff; margin-bottom: 5px; }
  .callout-desc { font-size: 16.5px; line-height: 1.38; color: #cbd5e1; }

  .grid-dual {
    display: grid;
    grid-template-columns: 1fr 48px 1fr;
    gap: 20px;
    align-items: center;
  }
  .dual-arrow {
    font-size: 42px;
    font-weight: 800;
    color: #ff4f00;
    text-align: center;
  }
  .dual-caption {
    margin-top: 14px;
    font-size: 19px;
    font-weight: 600;
    color: #cbd5e1;
    text-align: center;
  }

  .badge-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 22px;
  }
  .comp-badge {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 15px;
    font-weight: 700;
    padding: 8px 16px;
    border-radius: 8px;
    background: rgba(16, 185, 129, 0.14);
    border: 1px solid rgba(16, 185, 129, 0.38);
    color: #34d399;
  }
  .grid-two-even {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 32px;
    align-items: center;
  }

  .finale-wrap {
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 10px 60px;
  }
  .finale-title {
    font-size: 68px;
    font-weight: 800;
    line-height: 1.08;
    letter-spacing: -0.03em;
    max-width: 1220px;
    margin-bottom: 22px;
  }
  .finale-sub {
    font-size: 26px;
    color: #cbd5e1;
    max-width: 920px;
    margin-bottom: 34px;
    line-height: 1.4;
  }
  .finale-price-box {
    background: rgba(17, 24, 39, 0.88);
    border: 1px solid rgba(255, 79, 0, 0.45);
    border-radius: 20px;
    padding: 24px 48px;
    margin-bottom: 28px;
    box-shadow: 0 24px 60px rgba(255, 79, 0, 0.14);
  }
  .price-main {
    font-size: 40px;
    font-weight: 800;
    color: #ffffff;
    letter-spacing: -0.02em;
    margin-bottom: 6px;
  }
  .price-sub {
    font-size: 18px;
    color: #94a3b8;
  }
  .deploy-row {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    justify-content: center;
    margin-bottom: 30px;
  }
  .deploy-pill {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 16px;
    font-weight: 600;
    padding: 10px 20px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.07);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: #e2e8f0;
  }
  .cta-row {
    display: flex;
    gap: 20px;
  }
  .cta-btn {
    font-size: 24px;
    font-weight: 800;
    padding: 16px 36px;
    border-radius: 14px;
  }
  .cta-btn.primary {
    background: linear-gradient(135deg, #ff4f00, #ff7a1a);
    color: #ffffff;
    box-shadow: 0 12px 32px rgba(255, 79, 0, 0.38);
  }
  .cta-btn.secondary {
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.25);
    color: #ffffff;
  }
</style>
</head>
<body>
  <div class="stage">
    ${bgUri ? `<div class="cinema-bg" style="background-image: url('${bgUri}');"></div>` : ""}
    ${bgUri || transparentBg ? `<div class="cinema-scrim ${scrimClass}"></div>` : ""}
    <div class="grid-overlay"></div>
    <div class="content">
      ${renderSceneBody(scene)}
    </div>
  </div>
</body>
</html>`;
}

/**
 * Generates transparent 1920x1080 HUD + Lower-Third caption overlay PNG
 * so typography stays razor-sharp while the Keynote canvas smoothly animates underneath.
 */
export function buildOverlayHtml(videoMeta, scene, sceneIndex, totalScenes) {
  const progressPct = Math.round(((sceneIndex + 1) / totalScenes) * 100);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1920px;
    height: 1080px;
    overflow: hidden;
    background: transparent;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .top-hud {
    position: absolute;
    top: 30px;
    left: 84px;
    right: 84px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .brand-lockup {
    display: flex;
    align-items: center;
    gap: 14px;
    background: rgba(11, 15, 25, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.14);
    padding: 9px 18px;
    border-radius: 999px;
  }
  .brand-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #ff4f00;
    box-shadow: 0 0 12px #ff4f00;
  }
  .brand-name {
    font-size: 15px;
    font-weight: 800;
    letter-spacing: 0.18em;
    color: #ffffff;
    text-transform: uppercase;
  }
  .brand-product {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 13px;
    font-weight: 700;
    color: #38bdf8;
    border-left: 1px solid rgba(255, 255, 255, 0.2);
    padding-left: 14px;
    text-transform: uppercase;
    letter-spacing: 0.1em;
  }
  .step-hud {
    display: flex;
    align-items: center;
    gap: 14px;
    background: rgba(11, 15, 25, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.14);
    padding: 9px 18px;
    border-radius: 999px;
  }
  .step-txt {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 13px;
    font-weight: 700;
    color: #cbd5e1;
    letter-spacing: 0.12em;
  }
  .progress-track {
    width: 110px;
    height: 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    overflow: hidden;
  }
  .progress-fill {
    width: ${progressPct}%;
    height: 100%;
    background: linear-gradient(90deg, #ff4f00, #10b981);
    border-radius: 999px;
  }

  .lower-third-wrap {
    position: absolute;
    bottom: 36px;
    left: 0;
    right: 0;
    display: flex;
    justify-content: center;
    padding: 0 120px;
  }
  .lower-third {
    display: inline-flex;
    align-items: center;
    gap: 18px;
    background: rgba(9, 13, 24, 0.86);
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-left: 5px solid #ff4f00;
    border-radius: 14px;
    padding: 15px 28px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.65);
    max-width: 1480px;
  }
  .lt-tag {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 13px;
    font-weight: 700;
    color: #ff7a3d;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .lt-text {
    font-size: 24px;
    font-weight: 600;
    color: #f8fafc;
    line-height: 1.3;
    letter-spacing: -0.01em;
  }
</style>
</head>
<body>
  <div class="top-hud">
    <div class="brand-lockup">
      <span class="brand-dot"></span>
      <span class="brand-name">Eigenia Airlock</span>
      <span class="brand-product">${esc(videoMeta.productBadge)}</span>
    </div>
    <div class="step-hud">
      <span class="step-txt">0${sceneIndex + 1} / 0${totalScenes} · ${esc(scene.kicker || "OVERVIEW")}</span>
      <div class="progress-track"><div class="progress-fill"></div></div>
    </div>
  </div>
  <div class="lower-third-wrap">
    <div class="lower-third">
      <span class="lt-tag">${esc(scene.kicker || "AIRLOCK")}</span>
      <span class="lt-text">${esc(scene.caption)}</span>
    </div>
  </div>
</body>
</html>`;
}
