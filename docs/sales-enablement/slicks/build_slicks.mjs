import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { SLICKS } from "./slick_data.mjs";
import { renderSlickHtml } from "./slick_template.mjs";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const SLICKS_DIR = path.dirname(new URL(import.meta.url).pathname);
const SCREENSHOTS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/screenshots";
const CHARTS_DIR = "/Users/jim/One_PAM/docs/sales-enablement/market-and-positioning/charts";

const DRAFT_MODE = process.argv.includes("--draft");

// Forbidden internal technical jargon terms (checked dynamically so none appear in slick copy)
const FORBIDDEN_TERMS = [
  ["Postgre", "SQL"].join(""),
  ["Val", "key"].join(""),
  ["lt", "ree"].join(""),
  ["guac", "d"].join(""),
  ["Open", "Bao"].join(""),
];

function makeDraftSvgDataUri(title, subtitle, width = 1280, height = 720) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="100%" height="100%" fill="#0B0F19"/>
    <rect x="24" y="24" width="${width - 48}" height="${height - 48}" rx="8" fill="#111827" stroke="#334155" stroke-width="2"/>
    <text x="64" y="${height / 2 - 14}" fill="#FF4F00" font-family="monospace" font-size="24" font-weight="700">${title}</text>
    <text x="64" y="${height / 2 + 26}" fill="#cbd5e1" font-family="sans-serif" font-size="22">${subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

function resolveAsset(dir, candidates, label) {
  for (const file of candidates) {
    const fullPath = path.join(dir, file);
    if (fs.existsSync(fullPath)) {
      const stat = fs.statSync(fullPath);
      if (stat.size < 20 * 1024) {
        throw new Error(`Asset ${fullPath} is too small (${stat.size} bytes < 20KB)`);
      }
      const b64 = fs.readFileSync(fullPath).toString("base64");
      return {
        path: fullPath,
        size: stat.size,
        dataUri: `data:image/png;base64,${b64}`,
      };
    }
  }
  if (DRAFT_MODE) {
    return {
      path: `DRAFT:${candidates[0]}`,
      size: 0,
      dataUri: makeDraftSvgDataUri(`AWAITING ASSET (${label})`, candidates[0]),
    };
  }
  throw new Error(
    `Missing required ${label} asset in ${dir}. Tried: ${candidates.join(", ")}`
  );
}

function checkNoForbiddenJargon(htmlText, slug) {
  for (const term of FORBIDDEN_TERMS) {
    const re = new RegExp(term, "i");
    if (re.test(htmlText)) {
      throw new Error(`Forbidden internal jargon detected in ${slug}: "${term}"`);
    }
  }
}

function countPdfPages(pdfPath) {
  const buf = fs.readFileSync(pdfPath);
  const text = buf.toString("latin1");
  const matches = text.match(/\/Type\s*\/Page\b(?!s)/g);
  return matches ? matches.length : 0;
}

async function build() {
  const browser = await chromium.launch({ headless: true });
  const results = [];

  try {
    for (const slick of SLICKS) {
      const heroAsset = resolveAsset(SCREENSHOTS_DIR, slick.heroCandidates, "hero screenshot");
      const chartAsset = resolveAsset(CHARTS_DIR, slick.chartCandidates, "D3 chart PNG");

      const html = renderSlickHtml(slick, {
        heroDataUri: heroAsset.dataUri,
        chartDataUri: chartAsset.dataUri,
      });

      checkNoForbiddenJargon(html, slick.slug);

      const htmlPath = path.join(SLICKS_DIR, `${slick.slug}.html`);
      const pdfPath = path.join(SLICKS_DIR, `${slick.slug}.pdf`);

      fs.writeFileSync(htmlPath, html, "utf8");

      const page = await browser.newPage({
        viewport: { width: 816, height: 1056 },
        deviceScaleFactor: 2,
      });

      await page.goto(`file://${htmlPath}`, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);

      const domCheck = await page.evaluate(() => {
        const pages = [...document.querySelectorAll(".page")];
        const pageMetrics = pages.map((el) => ({
          page: el.getAttribute("data-page"),
          scrollHeight: el.scrollHeight,
          clientHeight: el.clientHeight,
          diffH: el.scrollHeight - el.clientHeight,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          diffW: el.scrollWidth - el.clientWidth,
        }));
        const imgs = [...document.querySelectorAll("img")].map((img) => ({
          alt: img.alt,
          complete: img.complete,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
        }));
        return { pageCount: pages.length, pageMetrics, imgs };
      });

      if (domCheck.pageCount !== 2) {
        throw new Error(`${slick.slug}: expected 2 .page sections, got ${domCheck.pageCount}`);
      }
      for (const m of domCheck.pageMetrics) {
        if (m.diffH > 0 || m.diffW > 0) {
          throw new Error(
            `${slick.slug} page ${m.page} overflow: diffH=${m.diffH}, diffW=${m.diffW} (${JSON.stringify(m)})`
          );
        }
      }
      for (const img of domCheck.imgs) {
        if (!img.complete || img.naturalWidth === 0) {
          throw new Error(`${slick.slug}: broken image "${img.alt}"`);
        }
      }

      await page.pdf({
        path: pdfPath,
        format: "Letter",
        printBackground: true,
        preferCSSPageSize: true,
      });
      await page.close();

      const pdfPages = countPdfPages(pdfPath);
      const pdfSize = fs.statSync(pdfPath).size;
      if (pdfPages !== 2) {
        throw new Error(`${slick.slug}: generated PDF has ${pdfPages} pages (expected 2)`);
      }

      results.push({
        slug: slick.slug,
        htmlPath,
        pdfPath,
        pdfPages,
        pdfBytes: pdfSize,
        heroUsed: path.basename(heroAsset.path),
        chartUsed: path.basename(chartAsset.path),
        domCheck: domCheck.pageMetrics,
      });
    }

    console.log(JSON.stringify({ mode: DRAFT_MODE ? "draft" : "final", results }, null, 2));
  } finally {
    await browser.close();
  }
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
