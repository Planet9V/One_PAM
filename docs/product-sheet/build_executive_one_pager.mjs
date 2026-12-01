import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const OUT_DIR = path.dirname(new URL(import.meta.url).pathname);
const HTML_PATH = path.join(OUT_DIR, "Eigenia-Airlock-Executive-One-Pager.html");
const PDF_PATH = path.join(OUT_DIR, "Eigenia-Airlock-Executive-One-Pager.pdf");
const HERO_IMG_PATH = path.join(OUT_DIR, "airlock-hero-ui.png");

const imgB64 = fs.readFileSync(HERO_IMG_PATH).toString("base64");
const dataUri = `data:image/png;base64,${imgB64}`;
const html = fs
  .readFileSync(HTML_PATH, "utf8")
  .replace(/(<img\s+id="hero-shot"\s+src=")[^"]+(")/, `$1${dataUri}$2`);
fs.writeFileSync(HTML_PATH, html, "utf8");

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1100 }, deviceScaleFactor: 2 });
  await page.goto(`file://${HTML_PATH}`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);

  const overflow = await page.evaluate(() =>
    [...document.querySelectorAll(".page")].map((el, i) => ({
      page: i + 1,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      diff: el.scrollHeight - el.clientHeight,
    }))
  );
  console.log("Page overflow check:", JSON.stringify(overflow));
  if (overflow.some((o) => o.diff > 2)) {
    throw new Error(`Page overflow detected: ${JSON.stringify(overflow)}`);
  }

  await page.pdf({
    path: PDF_PATH,
    format: "Letter",
    printBackground: true,
    preferCSSPageSize: true,
  });
  console.log(`Generated ${PDF_PATH} (${fs.statSync(PDF_PATH).size} bytes)`);
} finally {
  await browser.close();
}
