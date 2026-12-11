import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const OUT_DIR = path.dirname(new URL(import.meta.url).pathname);
const BASE_NAMES = [
  "PAM-Comparison-Whitepaper-Without-Airlock-Jim-McKenney",
  "PAM-Comparison-Whitepaper-With-Airlock-Jim-McKenney",
];

const browser = await chromium.launch({ headless: true });
try {
  for (const baseName of BASE_NAMES) {
    const HTML_PATH = path.join(OUT_DIR, `${baseName}.html`);
    const PDF_PATH = path.join(OUT_DIR, `${baseName}.pdf`);
    const page = await browser.newPage({
      viewport: { width: 1280, height: 1100 },
      deviceScaleFactor: 2,
    });
    await page.goto(`file://${HTML_PATH}`, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);

    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll(".page")].map((el, idx) => ({
        page: idx + 1,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        diff: el.scrollHeight - el.clientHeight,
      }))
    );
    console.log(`Page overflow check (${baseName}):`, JSON.stringify(overflow));
    if (overflow.some((o) => o.diff > 2)) {
      throw new Error(`Page overflow detected (${baseName}): ${JSON.stringify(overflow)}`);
    }

    await page.pdf({
      path: PDF_PATH,
      format: "Letter",
      printBackground: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    const stat = fs.statSync(PDF_PATH);
    console.log(`Generated ${PDF_PATH} (${stat.size} bytes)`);
    await page.close();
  }
} finally {
  await browser.close();
}
