#!/usr/bin/env node
/**
 * @file record_demo_clips.mjs
 * Captures 4 tight, clean 16:10 (1280x800, 30fps H.264) live UI demo clips from https://demo.eigenia.nl
 * using Playwright video recording + exact wall-clock action trimming via ffmpeg:
 *   - demo-five-rooms.mp4 (~9s): 5-Room sidebar glide + ⌘K Command Bar search
 *   - demo-live-glass-freeze.mp4 (~10s): Water Plant Clearwell Live Glass -> Soft-Freeze -> +15 Min -> Resume
 *   - demo-access-map.mp4 (~9s): Interactive Access Map + right-click AI Access Onboarding Wizard
 *   - demo-evidence-binder.mp4 (~8s): Compliance Evidence Binder + Preview Package
 */

import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const require = createRequire("/Users/jim/One_PAM/web/package.json");
const { chromium } = require("@playwright/test");

const DEMO_BASE = "https://demo.eigenia.nl";
const VIDEOS_DIR = path.dirname(new URL(import.meta.url).pathname);
const CLIPS_DIR = path.join(VIDEOS_DIR, "demo-clips");
const TMP_RAW_DIR = "/tmp/airlock-demo-raw";

fs.mkdirSync(CLIPS_DIR, { recursive: true });
fs.rmSync(TMP_RAW_DIR, { recursive: true, force: true });
fs.mkdirSync(TMP_RAW_DIR, { recursive: true });

function run(cmd, args) {
  return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

async function waitSettle(page, extraMs = 500) {
  await page.waitForLoadState("domcontentloaded").catch(() => {});
  await page.waitForTimeout(extraMs);
}

async function glideAndClick(page, locator, pauseBeforeMs = 300) {
  const box = await locator.boundingBox({ timeout: 4000 }).catch(() => null);
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 14 });
    await page.waitForTimeout(pauseBeforeMs);
  }
  await locator.click({ timeout: 5000 });
}

async function signInDemo(page, role = "elena") {
  await page.goto(`${DEMO_BASE}/login`, { waitUntil: "domcontentloaded", timeout: 25000 });
  await page.waitForLoadState("networkidle", { timeout: 10000 }).catch(() => {});
  await page.locator('#login-page-user, input[autocomplete="username"]').first().waitFor({ state: "visible", timeout: 15000 });
  if (role === "admin") {
    const btn = page.locator("button", { hasText: /System Admin/i }).first();
    if (await btn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await btn.click();
    } else {
      await page.locator('#login-page-user, input[autocomplete="username"]').first().fill("admin");
      await page.locator('#login-page-pass, input[type="password"]').first().fill("AirlockAdmin!2026");
      await page.locator('button[type="submit"]').first().click();
    }
  } else {
    const btn = page.locator("button", { hasText: /Elena/i }).first();
    if (await btn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await btn.click();
    } else {
      await page.locator('#login-page-user, input[autocomplete="username"]').first().fill("elena");
      await page.locator('#login-page-pass, input[type="password"]').first().fill("OTLead!2026");
      await page.locator('button[type="submit"]').first().click();
    }
  }
  await page.waitForURL((u) => !u.pathname.includes("/login"), { timeout: 20000 });
  await waitSettle(page, 800);
}

async function resetActiveDemoSessions(page) {
  const closedBanner = page.getByText("Airlocks Closed", { exact: false }).first();
  if (await closedBanner.isVisible({ timeout: 1500 }).catch(() => false)) {
    return;
  }
  await page.goto(`${DEMO_BASE}/approvals`, { waitUntil: "domcontentloaded", timeout: 25000 });
  await waitSettle(page, 700);
  for (let i = 0; i < 6; i++) {
    const dialogVisible = await page.locator('[role="dialog"]').first().isVisible({ timeout: 400 }).catch(() => false);
    if (dialogVisible) {
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(300);
    }
    const stopBtn = page.locator("button", { hasText: /\bStop\b/i }).first();
    if (!(await stopBtn.isVisible({ timeout: 1500 }).catch(() => false))) break;
    await stopBtn.click({ timeout: 4000 }).catch(() => {});
    const dialog = page.locator('[role="dialog"]').first();
    await dialog.waitFor({ state: "visible", timeout: 4000 }).catch(() => {});
    const reasonInput = dialog.locator("input").first();
    if (await reasonInput.isVisible({ timeout: 1000 }).catch(() => false)) {
      await reasonInput.fill("Fresh cinema demo capture");
    }
    const confirmKillBtn = dialog.locator("button", { hasText: /Confirm OT Kill/i }).first();
    if (await confirmKillBtn.isVisible({ timeout: 1200 }).catch(() => false)) {
      await confirmKillBtn.click({ timeout: 3000 }).catch(() => {});
    }
    const execBtn = dialog.locator("button", { hasText: /Execute Emergency Stop/i }).first();
    if (await execBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
      await execBtn.click({ timeout: 4000 }).catch(() => {});
    }
    await dialog.waitFor({ state: "hidden", timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(700);
  }
}

function finalizeRecording(rawWebm, outName, trimStartSec = 0) {
  const outMp4 = path.join(CLIPS_DIR, outName);
  const args = ["-y"];
  if (trimStartSec > 0.2) {
    args.push("-ss", trimStartSec.toFixed(2));
  }
  args.push(
    "-i", rawWebm,
    "-an",
    "-vf", "scale=1280:800:force_original_aspect_ratio=increase,crop=1280:800,fps=30,format=yuv420p",
    "-c:v", "libx264",
    "-preset", "fast",
    "-crf", "16",
    "-movflags", "+faststart",
    outMp4
  );
  run("ffmpeg", args);
  const info = JSON.parse(
    run("ffprobe", ["-v", "error", "-show_format", "-show_streams", "-of", "json", outMp4])
  );
  const v = info.streams.find((s) => s.codec_type === "video");
  const dur = parseFloat(info.format.duration);
  const mb = (fs.statSync(outMp4).size / (1024 * 1024)).toFixed(2);
  console.log(`  [CLIP OK] ${outName}: ${dur.toFixed(2)}s, ${v.width}x${v.height} ${v.codec_name}, ${mb} MB (trimmed ${trimStartSec.toFixed(2)}s setup)`);
  return outMp4;
}

async function openRecordedPage(browser, storage, url, clipSlug) {
  const rawDir = path.join(TMP_RAW_DIR, clipSlug);
  fs.mkdirSync(rawDir, { recursive: true });
  const recCtx = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    storageState: storage,
    recordVideo: { dir: rawDir, size: { width: 1280, height: 800 } },
  });
  const page = await recCtx.newPage();
  page.setDefaultTimeout(6000);
  const recStartMs = Date.now();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 25000 });
  await waitSettle(page, 900);
  return { recCtx, page, recStartMs };
}

async function recordFiveRooms(browser, elenaStorage) {
  console.log("\n[1/4] Recording demo-five-rooms.mp4...");
  const { recCtx, page, recStartMs } = await openRecordedPage(browser, elenaStorage, `${DEMO_BASE}/`, "five-rooms");
  await page.getByText("Airlock Live Glass", { exact: false }).first().waitFor({ state: "visible", timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(500);

  const trimStartSec = (Date.now() - recStartMs) / 1000;
  await page.waitForTimeout(900);

  for (const label of ["Machines", "Approvals & Orders", "Rules & Safety", "Evidence & People", "Home"]) {
    const link = page.locator("nav a, aside a, aside button", { hasText: label }).first();
    const box = await link.boundingBox({ timeout: 2000 }).catch(() => null);
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 10 });
      await page.waitForTimeout(300);
    }
  }

  const cmdBtn = page.locator("button", { hasText: /Command Bar/i }).first();
  if (await cmdBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
    await glideAndClick(page, cmdBtn, 250);
  } else {
    await page.keyboard.press("Meta+k");
  }
  await page.waitForTimeout(600);
  const cmdInput = page.locator('[role="dialog"] input, input[placeholder*="Search" i], input[placeholder*="Command" i]').first();
  if (await cmdInput.isVisible({ timeout: 2500 }).catch(() => false)) {
    await cmdInput.type("Water Clearwell", { delay: 55 });
    await page.waitForTimeout(1600);
    await page.keyboard.press("Escape");
  }
  await page.waitForTimeout(900);

  const video = page.video();
  await recCtx.close();
  finalizeRecording(await video.path(), "demo-five-rooms.mp4", trimStartSec);
}

async function recordLiveGlassFreeze(browser, elenaStorage) {
  console.log("\n[2/4] Recording demo-live-glass-freeze.mp4...");
  const { recCtx, page, recStartMs } = await openRecordedPage(browser, elenaStorage, `${DEMO_BASE}/`, "live-glass");
  await page.getByText("Airlock Live Glass", { exact: false }).first().waitFor({ state: "visible", timeout: 12000 }).catch(() => {});
  await page.waitForTimeout(500);

  // Start Water Plant Clearwell demo cleanly
  const launchBtn = page.locator("button", { hasText: /Start Water Plant Demo|Water Plant Clearwell/i }).first();
  if (await launchBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
    await launchBtn.click();
  }
  const pauseBtn = page.locator("button", { hasText: /Pause Safely \(Soft-Freeze\)/i }).first();
  await pauseBtn.waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);

  // Center the Live Glass card cleanly inside the 1280x800 frame before action begins
  await page.evaluate(() => window.scrollTo(0, 220));
  await page.waitForTimeout(500);

  const trimStartSec = (Date.now() - recStartMs) / 1000;
  await page.waitForTimeout(2000); // Live ticking countdown in emerald Read-Only Supervised mode

  if (await pauseBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await glideAndClick(page, pauseBtn, 400);
    await page.getByText(/Process Frozen|Output Held Safe/i).first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(2800); // Amber Safe Hold visible
  }

  const plusBtn = page.locator("button", { hasText: /\+15 Min/i }).first();
  if (await plusBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
    await glideAndClick(page, plusBtn, 300);
    await page.waitForTimeout(1400);
  }

  const resumeBtn = page.locator("button", { hasText: /Resume Session/i }).first();
  if (await resumeBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
    await glideAndClick(page, resumeBtn, 300);
    await page.waitForTimeout(1300);
  }

  const video = page.video();
  await recCtx.close();
  finalizeRecording(await video.path(), "demo-live-glass-freeze.mp4", trimStartSec);
}

async function recordAccessMap(browser, elenaStorage) {
  console.log("\n[3/4] Recording demo-access-map.mp4...");
  const { recCtx, page, recStartMs } = await openRecordedPage(browser, elenaStorage, `${DEMO_BASE}/graph`, "access-map");
  await page.locator(".react-flow__node, svg").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1000);

  const fitBtn = page.locator(".react-flow__controls-fitview").first();
  if (await fitBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
    await fitBtn.click().catch(() => {});
    await page.waitForTimeout(600);
  }
  await page.evaluate(() => window.scrollTo(0, 120));

  const trimStartSec = (Date.now() - recStartMs) / 1000;
  await page.waitForTimeout(1400);

  const nodes = page.locator(".react-flow__node");
  const nodeCount = await nodes.count().catch(() => 0);
  if (nodeCount > 0) {
    const targetNode = nodes.nth(Math.min(3, nodeCount - 1));
    const box = await targetNode.boundingBox({ timeout: 3000 }).catch(() => null);
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
      await page.waitForTimeout(600);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "right" });
      await page.waitForTimeout(1800);
      const wizardOpt = page.getByText(/AI Access Onboarding|Model Access/i).first();
      if (await wizardOpt.isVisible({ timeout: 2000 }).catch(() => false)) {
        await glideAndClick(page, wizardOpt, 300);
        await page.waitForTimeout(2600);
      } else {
        await page.waitForTimeout(1800);
      }
    }
  } else {
    await page.mouse.move(640, 420, { steps: 20 });
    await page.waitForTimeout(2500);
  }

  const video = page.video();
  await recCtx.close();
  finalizeRecording(await video.path(), "demo-access-map.mp4", trimStartSec);
}

async function recordEvidenceBinder(browser, adminStorage) {
  console.log("\n[4/4] Recording demo-evidence-binder.mp4...");
  const { recCtx, page, recStartMs } = await openRecordedPage(browser, adminStorage, `${DEMO_BASE}/audits`, "evidence-binder");
  await page.getByText(/Evidence Binder|Tamper-Evident|Compliance/i).first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(900);

  const trimStartSec = (Date.now() - recStartMs) / 1000;
  await page.waitForTimeout(1200);

  const previewBtn = page.locator("button", { hasText: /Preview Package/i }).first();
  if (await previewBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await glideAndClick(page, previewBtn, 350);
    await page.waitForTimeout(2000);
  }

  await page.evaluate(() => window.scrollBy({ top: 240, behavior: "smooth" }));
  await page.waitForTimeout(2400);

  const video = page.video();
  await recCtx.close();
  finalizeRecording(await video.path(), "demo-evidence-binder.mp4", trimStartSec);
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    // Prepare both authenticated sessions cleanly up front
    const elenaPrep = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const elenaPage = await elenaPrep.newPage();
    await signInDemo(elenaPage, "elena");
    await resetActiveDemoSessions(elenaPage);
    const elenaStorage = await elenaPrep.storageState();
    await elenaPrep.close();

    const adminPrep = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const adminPage = await adminPrep.newPage();
    await signInDemo(adminPage, "admin");
    const adminStorage = await adminPrep.storageState();
    await adminPrep.close();

    await recordFiveRooms(browser, elenaStorage);
    await recordLiveGlassFreeze(browser, elenaStorage);
    await recordAccessMap(browser, elenaStorage);
    await recordEvidenceBinder(browser, adminStorage);
  } finally {
    await browser.close();
    fs.rmSync(TMP_RAW_DIR, { recursive: true, force: true });
  }
  console.log("\nAll 4 live interactive demo clips saved to:", CLIPS_DIR);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
