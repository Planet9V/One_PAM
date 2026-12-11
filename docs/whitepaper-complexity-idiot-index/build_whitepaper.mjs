import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const OUT_DIR = path.dirname(new URL(import.meta.url).pathname);
const HTML_PATH = path.join(OUT_DIR, "Complexity-Idiot-Index-Whitepaper-Jim-McKenney.html");
const PDF_PATH = path.join(OUT_DIR, "Complexity-Idiot-Index-Whitepaper-Jim-McKenney.pdf");

const browser = await chromium.launch({ headless: true });
try {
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
  console.log("Page overflow check:", JSON.stringify(overflow));
  if (overflow.some((o) => o.diff > 2)) {
    throw new Error(`Page overflow detected: ${JSON.stringify(overflow)}`);
  }

  await page.pdf({
    path: PDF_PATH,
    format: "Letter",
    printBackground: true,
    margin: { top: 0, right: 0, bottom: 0, left: 0 },
  });
  const stat = fs.statSync(PDF_PATH);
  console.log(`Generated ${PDF_PATH} (${stat.size} bytes)`);
} finally {
  await browser.close();
}
