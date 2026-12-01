import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const OUT_DIR = path.dirname(new URL(import.meta.url).pathname);
const HTML_PATH = path.join(OUT_DIR, "Eigenia-Airlock-Product-Spec-Sheet.html");
const PDF_PATH = path.join(OUT_DIR, "Eigenia-Airlock-Product-Spec-Sheet.pdf");
const HERO_IMG_PATH = path.join(OUT_DIR, "airlock-hero-ui.png");

function readAdminPassword() {
  try {
    const envText = fs.readFileSync("/Users/jim/One_PAM/docker/.env", "utf8");
    const match = envText.match(/^AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD=(.+)$/m);
    if (match && match[1]) return match[1].trim();
  } catch {
    // Fallback to default test password if docker/.env is absent
  }
  return "AirlockAdmin!2026";
}

async function captureLiveHero(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await ctx.newPage();
  const password = readAdminPassword();
  await page.goto("http://127.0.0.1:4600/login", { waitUntil: "domcontentloaded", timeout: 15000 });
  await page.waitForTimeout(800);
  const passInput = page.locator("#login-page-pass");
  if (await passInput.isVisible().catch(() => false)) {
    await passInput.fill(password);
    await page.getByRole("button", { name: "Sign In" }).click();
    await page.waitForSelector("text=admin (SystemAdmin)", { timeout: 10000 });
  }
  await page.goto("http://127.0.0.1:4600/graph", { waitUntil: "domcontentloaded", timeout: 15000 });
  await page.waitForSelector(".react-flow", { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1500);
  // Hide top sticky header so graph screenshot is completely clean
  await page.evaluate(() => {
    const hdr = document.querySelector("header");
    if (hdr) hdr.style.display = "none";
  });
  const flowEl = page.locator(".react-flow").first();
  if (await flowEl.isVisible().catch(() => false)) {
    await flowEl.scrollIntoViewIfNeeded();
    const fitBtn = page.locator(".react-flow__controls-fitview").first();
    if (await fitBtn.isVisible().catch(() => false)) {
      await fitBtn.click();
      await page.waitForTimeout(500);
    }
    await flowEl.screenshot({ path: HERO_IMG_PATH });
  } else {
    await page.screenshot({ path: HERO_IMG_PATH, clip: { x: 260, y: 140, width: 1120, height: 360 } });
  }
  await ctx.close();
}

const browser = await chromium.launch({ headless: true });
try {
  try {
    await captureLiveHero(browser);
  } catch (err) {
    if (!fs.existsSync(HERO_IMG_PATH)) {
      throw err;
    }
    console.warn(`Live hero capture skipped (using existing ${HERO_IMG_PATH}): ${err.message}`);
  }

  const imgB64 = fs.readFileSync(HERO_IMG_PATH).toString("base64");
  const dataUri = `data:image/png;base64,${imgB64}`;
  let html = fs.readFileSync(HTML_PATH, "utf8");
  html = html.replace(
    /(<img\s+id="hero-shot"\s+src=")[^"]+(")/,
    `$1${dataUri}$2`
  );
  fs.writeFileSync(HTML_PATH, html, "utf8");

  const page = await browser.newPage();
  await page.goto(`file://${HTML_PATH}`, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);

  const overflow = await page.evaluate(() =>
    [...document.querySelectorAll(".page")].map((el) => ({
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
  console.log("Generated PDF:", PDF_PATH, fs.statSync(PDF_PATH).size, "bytes");
} finally {
  await browser.close();
}
