import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const ROOT_DIR = path.dirname(new URL(import.meta.url).pathname);
const HTML_PATH = path.join(ROOT_DIR, "d3-market-and-tco-charts.html");
const CHARTS_DIR = path.join(ROOT_DIR, "charts");

const CHART_TARGETS = [
  { selector: "#chart-tam-sam-som", filename: "chart-tam-sam-som.png" },
  { selector: "#chart-5yr-tco-escape", filename: "chart-5yr-tco-escape.png" },
  { selector: "#chart-deployment-velocity", filename: "chart-deployment-velocity.png" },
];

fs.mkdirSync(CHARTS_DIR, { recursive: true });

const browser = await chromium.launch({ headless: true });
try {
  const ctx = await browser.newContext({
    viewport: { width: 1400, height: 2400 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();

  page.on("pageerror", (err) => {
    console.error("Page error while rendering D3 charts:", err);
  });

  await page.goto(`file://${HTML_PATH}`, { waitUntil: "networkidle", timeout: 30000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);

  const svgCheck = await page.evaluate(() => {
    const svgs = [...document.querySelectorAll("svg")];
    return svgs.map((el) => ({
      parent: el.parentElement?.id || "unknown",
      children: el.children.length,
      width: el.getBoundingClientRect().width,
      height: el.getBoundingClientRect().height,
    }));
  });
  console.log("Rendered D3 SVG check:", JSON.stringify(svgCheck));

  if (svgCheck.length !== 3 || svgCheck.some((s) => s.children < 5 || s.width < 500)) {
    throw new Error(`D3 chart rendering failed verification: ${JSON.stringify(svgCheck)}`);
  }

  for (const target of CHART_TARGETS) {
    const outPath = path.join(CHARTS_DIR, target.filename);
    const locator = page.locator(target.selector);
    await locator.scrollIntoViewIfNeeded();
    await locator.screenshot({ path: outPath });
    const stat = fs.statSync(outPath);
    console.log(`Rendered ${outPath} (${stat.size} bytes)`);
    if (stat.size <= 20 * 1024) {
      throw new Error(`Chart PNG ${outPath} is too small (${stat.size} bytes <= 20KB)`);
    }
  }

  await ctx.close();
} finally {
  await browser.close();
}
