/**
 * @file storyboard.mjs
 * Apple-keynote 1920x1080 HTML/CSS scene & whisper-thin HUD overlay generator
 * for Eigenia Airlock sales-enablement explainer films (Steve Jobs v2 aesthetic).
 */

import fs from "node:fs";
import path from "node:path";

const SCREENSHOTS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/screenshots";
const CHARTS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/market-and-positioning/charts";
const NANO_STILLS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/videos/nano-banana-stills";

/**
 * Exact 1920x1080 pixel slot where `ffmpeg` composites live 16:10 Playwright demo clips
 * seamlessly inside the borderless obsidian glass frame of `live_demo_showcase` scenes.
 */
export const DEMO_SLOTS = {
  showcase: { x: 84, y: 266, w: 1168, h: 730 },
};

/**
 * Load a PNG asset from screenshots, charts, or Nano Banana stills as a base64 data URI.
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

function toneStyles(tone = "orange") {
  if (tone === "emerald") {
    return {
      dot: "#34d399",
      pill: "background: rgba(16,185,129,0.14); color: #34d399; border: 1px solid rgba(16,185,129,0.38);",
    };
  }
  if (tone === "cyan") {
    return {
      dot: "#38bdf8",
      pill: "background: rgba(56,189,248,0.14); color: #38bdf8; border: 1px solid rgba(56,189,248,0.38);",
    };
  }
  return {
    dot: "#ff5c16",
    pill: "background: rgba(255,79,0,0.16); color: #ff7a3d; border: 1px solid rgba(255,79,0,0.42);",
  };
}

/**
 * Sleek borderless Apple-style obsidian glass frame (zero red/yellow/green traffic lights).
 */
function renderGlassFrame(imgUri, title, badgeText = "", badgeTone = "orange", maxH = "640px") {
  const t = toneStyles(badgeTone);
  return `
    <div class="glass-frame">
      <div class="glass-bar">
        <div class="glass-brand">
          <span class="glass-dot" style="background:${t.dot}; box-shadow: 0 0 8px ${t.dot};"></span>
          <span class="glass-title">${esc(title)}</span>
        </div>
        ${badgeText ? `<div class="glass-pill" style="${t.pill}">${esc(badgeText)}</div>` : `<div></div>`}
      </div>
      <div class="glass-body">
        <img src="${imgUri}" alt="${esc(title)}" style="max-height:${maxH};" />
      </div>
    </div>
  `;
}

/**
 * Render scene body HTML for each keynote layout.
 */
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
            <div class="eyebrow-label">${esc(scene.eyebrow)}</div>
            <h1 class="hero-title">${scene.headlineHtml}</h1>
            <p class="hero-sub">${esc(scene.subhead)}</p>
            <div class="metrics-row">${metricsHtml}</div>
          </div>
          <div class="hero-right">
            ${renderGlassFrame(heroImg, scene.imageLabel || "eigenia.nl", scene.imageBadge || "APACHE-2.0", scene.badgeTone || "orange", "610px")}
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
          <div class="eyebrow-label">${esc(scene.eyebrow)}</div>
          <h2 class="slide-title">${scene.headlineHtml}</h2>
        </div>
        <div class="grid-contrast">
          <div class="contrast-stack">
            <div class="glass-card bad">
              <div class="card-kicker bad">${esc(scene.oldTitle || "LEGACY IT PAM")}</div>
              <ul>${oldItems}</ul>
            </div>
            <div class="glass-card good">
              <div class="card-kicker good">${esc(scene.newTitle || "EIGENIA AIRLOCK (APACHE-2.0)")}</div>
              <ul>${newItems}</ul>
            </div>
          </div>
          <div class="chart-stage">
            ${renderGlassFrame(chartImg, scene.imageLabel || "5-Year Economics", scene.imageBadge || "TCO ANALYSIS", "emerald", "620px")}
          </div>
        </div>
      `;
    }

    case "live_demo_showcase": {
      const fallbackUri = scene.image ? loadAssetDataUri(scene.image) : null;
      const t = toneStyles(scene.badgeTone || "emerald");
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
        <div class="section-head fixed-head">
          <div class="eyebrow-label">${esc(scene.eyebrow)}</div>
          <h2 class="slide-title tight">${scene.headlineHtml}</h2>
        </div>
        <div class="grid-showcase-live">
          <div class="glass-frame live-demo-frame">
            <div class="glass-bar">
              <div class="glass-brand">
                <span class="glass-dot" style="background:${t.dot}; box-shadow: 0 0 8px ${t.dot};"></span>
                <span class="glass-title">${esc(scene.imageLabel || "Eigenia Airlock")}</span>
              </div>
              ${scene.imageBadge ? `<div class="glass-pill" style="${t.pill}">${esc(scene.imageBadge)}</div>` : `<div></div>`}
            </div>
            <div class="live-demo-slot">
              ${fallbackUri ? `<img src="${fallbackUri}" alt="${esc(scene.imageLabel || "")}" />` : ""}
            </div>
          </div>
          <div class="showcase-side">${calloutsHtml}</div>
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
          <div class="eyebrow-label">${esc(scene.eyebrow)}</div>
          <h2 class="slide-title">${scene.headlineHtml}</h2>
        </div>
        <div class="grid-showcase">
          <div class="showcase-main">
            ${renderGlassFrame(mainImg, scene.imageLabel || "Eigenia Airlock", scene.imageBadge || "LIVE WORKSPACE", scene.badgeTone || "orange", "640px")}
          </div>
          <div class="showcase-side">${calloutsHtml}</div>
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
          <div class="eyebrow-label">${esc(scene.eyebrow)}</div>
          <h2 class="slide-title">${scene.headlineHtml}</h2>
        </div>
        <div class="badge-strip">${badges}</div>
        <div class="grid-two-even">
          <div>
            ${renderGlassFrame(leftImg, scene.leftLabel, scene.leftBadge || "AUDIT READY", "emerald", "520px")}
          </div>
          <div>
            ${renderGlassFrame(rightImg, scene.rightLabel, scene.rightBadge || "VELOCITY", "cyan", "520px")}
          </div>
        </div>
      `;
    }

    case "cta_finale": {
      const pillars = (
        scene.pillars || [
          "Docker Host",
          "2× Pi 5 Rack (~$1K)",
          "Server HA ($7K+)",
          "Your Cloud ($0 HW)",
          "Dedicated Private Cloud",
        ]
      )
        .map((p) => `<div class="deploy-pill">${esc(p)}</div>`)
        .join("");
      return `
        <div class="finale-wrap">
          <div class="eyebrow-label">${esc(scene.eyebrow)}</div>
          <h1 class="finale-title">${scene.headlineHtml}</h1>
          <p class="finale-sub">${esc(scene.subhead)}</p>
          <div class="finale-price-box">
            <div class="oss-kicker">${esc(scene.ossTag || "FREE APACHE-2.0 OPEN-SOURCE SOFTWARE · ZERO SEAT OR SOFTWARE FEES")}</div>
            <div class="price-main">${esc(scene.priceMain || "Install & Config from ~$10,000  ·  Support from $800 / mo")}</div>
            <div class="price-sub">${esc(scene.priceSub || "Example: 20-employee, 10-vendor co-op · Focused Utilities, Manufacturing, Transit & Water packs")}</div>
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
  const isLiveDemo = scene.layout === "live_demo_showcase";

  const heroScrimCss = transparentBg
    ? `background:
      linear-gradient(104deg, rgba(7, 11, 20, 0.88) 0%, rgba(7, 11, 20, 0.66) 52%, rgba(7, 11, 20, 0.44) 100%),
      radial-gradient(960px 640px at 85% 20%, rgba(255, 79, 0, 0.12), transparent 65%);`
    : `background:
      linear-gradient(104deg, rgba(7, 11, 20, 0.92) 0%, rgba(7, 11, 20, 0.74) 50%, rgba(7, 11, 20, 0.52) 100%),
      radial-gradient(960px 640px at 85% 20%, rgba(255, 79, 0, 0.12), transparent 65%);`;

  const finaleScrimCss = transparentBg
    ? `background: radial-gradient(ellipse at center, rgba(7, 11, 20, 0.66) 0%, rgba(7, 11, 20, 0.88) 85%);`
    : `background: radial-gradient(ellipse at center, rgba(7, 11, 20, 0.72) 0%, rgba(7, 11, 20, 0.92) 82%);`;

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
    padding: 88px 84px 64px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    background: ${transparentBg
      ? "transparent"
      : `radial-gradient(1100px 680px at 14% 12%, rgba(255, 79, 0, 0.16), transparent 60%),
      radial-gradient(960px 640px at 88% 82%, rgba(16, 185, 129, 0.12), transparent 62%),
      radial-gradient(800px 520px at 58% 18%, rgba(56, 189, 248, 0.08), transparent 60%),
      linear-gradient(160deg, #070b14 0%, #0b1120 55%, #070b14 100%)`};
  }
  .stage.is-live-demo {
    padding: 74px 84px 0;
    justify-content: flex-start;
  }
  .cinema-bg {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: center;
    opacity: 0.42;
    filter: saturate(1.06) contrast(1.04);
    z-index: 0;
    pointer-events: none;
  }
  .cinema-scrim {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
  }
  .cinema-scrim.scrim-hero { ${heroScrimCss} }
  .cinema-scrim.scrim-finale { ${finaleScrimCss} }
  .grid-overlay {
    position: absolute;
    inset: 0;
    z-index: 1;
    background-image:
      linear-gradient(to right, rgba(255,255,255,0.025) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(255,255,255,0.025) 1px, transparent 1px);
    background-size: 64px 64px;
    mask-image: radial-gradient(ellipse at center, black 40%, transparent 88%);
    pointer-events: none;
  }
  .content {
    position: relative;
    z-index: 2;
    width: 100%;
  }

  .eyebrow-label {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 14px;
    font-weight: 700;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: #ff7a3d;
    margin-bottom: 14px;
  }
  .accent { color: #ff5c16; }
  .emerald { color: #34d399; }
  .cyan { color: #38bdf8; }

  .hero-title {
    font-size: 72px;
    font-weight: 800;
    line-height: 1.04;
    letter-spacing: -0.035em;
    margin-bottom: 22px;
    color: #ffffff;
  }
  .hero-sub {
    font-size: 26px;
    line-height: 1.4;
    color: #94a3b8;
    max-width: 660px;
    margin-bottom: 36px;
  }
  .slide-title {
    font-size: 56px;
    font-weight: 800;
    line-height: 1.07;
    letter-spacing: -0.03em;
    color: #ffffff;
    margin-bottom: 24px;
  }
  .slide-title.tight {
    font-size: 52px;
    line-height: 1.06;
    margin-bottom: 0;
  }
  .section-head { margin-bottom: 18px; }
  .section-head.fixed-head {
    height: 144px;
    margin-bottom: 12px;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
  }
  .section-head.fixed-head .eyebrow-label {
    margin-bottom: 8px;
  }

  .grid-hero {
    display: grid;
    grid-template-columns: 0.90fr 1.10fr;
    gap: 56px;
    align-items: center;
  }
  .metrics-row {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 16px;
  }
  .metric-card {
    background: rgba(17, 24, 39, 0.72);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-top: 2px solid #ff4f00;
    border-radius: 14px;
    padding: 18px 20px;
  }
  .metric-val {
    font-size: 27px;
    font-weight: 800;
    color: #ffffff;
    letter-spacing: -0.02em;
    margin-bottom: 4px;
  }
  .metric-lbl {
    font-size: 14px;
    color: #94a3b8;
    font-weight: 500;
  }

  /* Apple-style obsidian glass frame (no fake OS window dots) */
  .glass-frame {
    background: rgba(11, 15, 25, 0.84);
    border-radius: 18px;
    overflow: hidden;
    box-shadow:
      0 0 0 1px rgba(255, 255, 255, 0.14),
      0 40px 100px rgba(0, 0, 0, 0.72);
  }
  .glass-bar {
    height: 36px;
    padding: 0 18px;
    background: rgba(9, 13, 22, 0.96);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .glass-brand {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .glass-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    display: inline-block;
  }
  .glass-title {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 12.5px;
    color: #cbd5e1;
    letter-spacing: 0.03em;
  }
  .glass-pill {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 11px;
    font-weight: 700;
    padding: 3px 10px;
    border-radius: 999px;
    letter-spacing: 0.08em;
  }
  .glass-body {
    background: #070b14;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .glass-body img {
    width: 100%;
    height: auto;
    object-fit: contain;
    display: block;
  }

  .grid-showcase-live {
    display: grid;
    grid-template-columns: 1168px 536px;
    gap: 48px;
    align-items: center;
  }
  .live-demo-frame {
    width: 1168px;
  }
  .live-demo-slot {
    width: 1168px;
    height: 730px;
    background: #070b14;
    overflow: hidden;
  }
  .live-demo-slot img {
    width: 1168px;
    height: 730px;
    object-fit: cover;
    display: block;
  }

  .grid-contrast {
    display: grid;
    grid-template-columns: 0.80fr 1.20fr;
    gap: 44px;
    align-items: center;
  }
  .contrast-stack {
    display: flex;
    flex-direction: column;
    gap: 20px;
  }
  .glass-card {
    background: rgba(17, 24, 39, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 16px;
    padding: 24px 28px;
  }
  .glass-card.bad { border-left: 4px solid #ef4444; }
  .glass-card.good { border-left: 4px solid #10b981; }
  .card-kicker {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.14em;
    margin-bottom: 12px;
  }
  .card-kicker.bad { color: #f87171; }
  .card-kicker.good { color: #34d399; }
  .glass-card ul { list-style: none; display: flex; flex-direction: column; gap: 10px; }
  .glass-card li {
    font-size: 20px;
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
    gap: 40px;
    align-items: center;
  }
  .showcase-side {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .callout-card {
    background: rgba(17, 24, 39, 0.76);
    border: 1px solid rgba(255, 255, 255, 0.11);
    border-radius: 16px;
    padding: 24px 26px;
    display: grid;
    grid-template-columns: 44px 1fr;
    gap: 18px;
    align-items: start;
  }
  .callout-num {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    background: rgba(255, 79, 0, 0.14);
    border: 1px solid rgba(255, 79, 0, 0.4);
    color: #ff7a3d;
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 16px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .callout-title { font-size: 22px; font-weight: 700; color: #ffffff; margin-bottom: 6px; letter-spacing: -0.015em; }
  .callout-desc { font-size: 17px; line-height: 1.42; color: #94a3b8; }

  .badge-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 24px;
  }
  .comp-badge {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 14px;
    font-weight: 700;
    padding: 7px 15px;
    border-radius: 8px;
    background: rgba(16, 185, 129, 0.12);
    border: 1px solid rgba(16, 185, 129, 0.35);
    color: #34d399;
  }
  .grid-two-even {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 36px;
    align-items: center;
  }

  .finale-wrap {
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 10px 48px;
  }
  .finale-title {
    font-size: 72px;
    font-weight: 800;
    line-height: 1.04;
    letter-spacing: -0.035em;
    max-width: 1280px;
    margin-bottom: 20px;
  }
  .finale-sub {
    font-size: 25px;
    color: #94a3b8;
    max-width: 980px;
    margin-bottom: 34px;
    line-height: 1.4;
  }
  .finale-price-box {
    background: rgba(11, 15, 25, 0.84);
    border: 1px solid rgba(255, 79, 0, 0.42);
    border-radius: 20px;
    padding: 26px 52px;
    margin-bottom: 28px;
    box-shadow: 0 28px 70px rgba(0, 0, 0, 0.55);
  }
  .oss-kicker {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.14em;
    color: #34d399;
    margin-bottom: 10px;
  }
  .price-main {
    font-size: 38px;
    font-weight: 800;
    color: #ffffff;
    letter-spacing: -0.025em;
    margin-bottom: 8px;
  }
  .price-sub {
    font-size: 17.5px;
    color: #cbd5e1;
  }
  .deploy-row {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    justify-content: center;
    margin-bottom: 34px;
  }
  .deploy-pill {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 14.5px;
    font-weight: 600;
    padding: 9px 18px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.14);
    color: #e2e8f0;
  }
  .cta-row {
    display: flex;
    gap: 20px;
  }
  .cta-btn {
    font-size: 23px;
    font-weight: 800;
    padding: 16px 38px;
    border-radius: 14px;
  }
  .cta-btn.primary {
    background: linear-gradient(135deg, #ff4f00, #ff7a1a);
    color: #ffffff;
    box-shadow: 0 12px 32px rgba(255, 79, 0, 0.36);
  }
  .cta-btn.secondary {
    background: rgba(255, 255, 255, 0.07);
    border: 1px solid rgba(255, 255, 255, 0.22);
    color: #ffffff;
  }
</style>
</head>
<body>
  <div class="stage ${isLiveDemo ? "is-live-demo" : ""}">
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
 * Generates whisper-thin transparent 1920x1080 HUD overlay:
 * - 3px top progress hairline
 * - Clean borderless top-left Eigenia wordmark
 * - Quiet top-right chapter indicator
 * Zero boxed pills and zero redundant boxed lower-third captions (.srt carries optional subtitles).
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
  .progress-hairline {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 3px;
    background: rgba(255, 255, 255, 0.07);
  }
  .progress-fill {
    width: ${progressPct}%;
    height: 100%;
    background: linear-gradient(90deg, #ff4f00, #10b981);
  }
  .top-hud {
    position: absolute;
    top: 28px;
    left: 84px;
    right: 84px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .brand-lockup {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    opacity: 0.84;
  }
  .brand-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #ff4f00;
    box-shadow: 0 0 10px #ff4f00;
  }
  .brand-name {
    font-size: 13.5px;
    font-weight: 800;
    letter-spacing: 0.22em;
    color: #f8fafc;
    text-transform: uppercase;
  }
  .brand-product {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 12.5px;
    font-weight: 600;
    color: #94a3b8;
    border-left: 1px solid rgba(255, 255, 255, 0.18);
    padding-left: 12px;
    text-transform: uppercase;
    letter-spacing: 0.12em;
  }
  .chapter-txt {
    font-family: "SF Mono", "JetBrains Mono", ui-monospace, monospace;
    font-size: 12.5px;
    font-weight: 600;
    color: #cbd5e1;
    opacity: 0.62;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }
</style>
</head>
<body>
  <div class="progress-hairline"><div class="progress-fill"></div></div>
  <div class="top-hud">
    <div class="brand-lockup">
      <span class="brand-dot"></span>
      <span class="brand-name">Eigenia Airlock</span>
      <span class="brand-product">${esc(videoMeta.productBadge)}</span>
    </div>
    <span class="chapter-txt">0${sceneIndex + 1} / 0${totalScenes} · ${esc(scene.kicker || "OVERVIEW")}</span>
  </div>
</body>
</html>`;
}
