import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('/Users/jim/One_PAM/web/package.json');
const { chromium } = require('@playwright/test');

const OUT_DIR = '/Users/jim/One_PAM/docs/sales-enablement/screenshots';
const DEMO_BASE = 'https://demo.eigenia.nl';

fs.mkdirSync(OUT_DIR, { recursive: true });

async function waitForSettle(page, extraMs = 800) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  await page.evaluate(async () => {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
  });
  // Wait for any skeleton bars or loading spinners to vanish
  await page.waitForFunction(() => {
    const skeletons = document.querySelectorAll('.h-14.w-full.animate-pulse, [data-loading="true"]');
    const spinners = document.querySelectorAll('svg.animate-spin');
    return skeletons.length === 0 && spinners.length === 0;
  }, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(extraMs);
}

async function capturePng(page, filename, fullPage = false) {
  const outPath = path.join(OUT_DIR, filename);
  await page.screenshot({ path: outPath, fullPage, animations: 'allow' });
  const stat = fs.statSync(outPath);
  if (stat.size <= 20 * 1024) {
    throw new Error(`Screenshot ${filename} too small: ${stat.size} bytes`);
  }
  console.log(`Captured ${outPath} (${stat.size} bytes)`);
  return { filename, path: outPath, size: stat.size };
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const results = [];

  try {
    // 1-4: Authenticated Demo Sandbox captures
    const demoContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    const page = await demoContext.newPage();

    console.log('Navigating to demo login...');
    await page.goto(`${DEMO_BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForSettle(page, 600);

    // Prefer 1-click Elena demo button if visible, else fill credentials
    const elenaBtn = page.locator('button', { hasText: /Elena/i }).first();
    if (await elenaBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
      console.log('Clicking 1-click Elena demo sign-in button...');
      await elenaBtn.click();
    } else {
      console.log('Filling Elena credentials...');
      await page.locator('input[name="username"], input[autocomplete="username"], input[type="text"]').first().fill('elena');
      await page.locator('input[name="password"], input[type="password"]').first().fill('OTLead!2026');
      await page.locator('button[type="submit"]').first().click();
    }

    await page.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 25000 });
    await page.getByText('Airlock Live Glass', { exact: false }).first().waitFor({ state: 'visible', timeout: 20000 });
    await waitForSettle(page, 1000);

    // If a leftover demo session exists from an earlier run, clear it once on /approvals so 5-room home is pristine
    const airlocksClosed = page.getByText('Airlocks Closed', { exact: false }).first();
    if (!(await airlocksClosed.isVisible({ timeout: 1500 }).catch(() => false))) {
      console.log('Clearing leftover active demo sessions on /approvals for pristine 5-room home...');
      await page.goto(`${DEMO_BASE}/approvals`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitForSettle(page, 800);
      for (let attempt = 0; attempt < 5; attempt++) {
        const stopBtn = page.locator('button', { hasText: /\bStop\b/i }).first();
        if (!(await stopBtn.isVisible({ timeout: 2000 }).catch(() => false))) break;
        await stopBtn.click();
        const dialog = page.locator('[role="dialog"]').first();
        await dialog.waitFor({ state: 'visible', timeout: 5000 });
        const reasonInput = dialog.locator('input').first();
        if (await reasonInput.isVisible({ timeout: 1500 }).catch(() => false)) {
          await reasonInput.fill('Resetting live demo walkthrough');
        }
        const confirmKillBtn = dialog.locator('button', { hasText: /Confirm OT Kill/i }).first();
        if (await confirmKillBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
          await confirmKillBtn.click();
        }
        const execBtn = dialog.locator('button', { hasText: /Execute Emergency Stop/i }).first();
        await execBtn.click();
        await dialog.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
        await waitForSettle(page, 1000);
      }
      await page.goto(`${DEMO_BASE}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.getByText('Airlock Live Glass', { exact: false }).first().waitFor({ state: 'visible', timeout: 20000 });
      await waitForSettle(page, 1000);
    }

    // Ensure clean 5-room home view
    await page.evaluate(() => window.scrollTo(0, 0));
    results.push(await capturePng(page, 'airlock-5-room-home.png'));

    // 2. Trigger Water Plant Clearwell Live Glass simulation (or ensure active non-frozen Water Plant Clearwell)
    const startWaterBtn = page.locator('button', { hasText: /Start Water Plant Demo/i }).first();
    const launchWaterBtn = page.locator('button', { hasText: /Water Plant Clearwell/i }).first();
    const resumeBtn = page.locator('button', { hasText: /Resume Session/i }).first();
    const pauseBtn = page.locator('button', { hasText: /Pause Safely \(Soft-Freeze\)/i }).first();

    if (await startWaterBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      console.log('Clicking Start Water Plant Demo...');
      await startWaterBtn.click();
    } else if (await launchWaterBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      console.log('Clicking Water Plant Clearwell launch button...');
      await launchWaterBtn.click();
    } else if (await resumeBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      console.log('Existing session was frozen; resuming first...');
      await resumeBtn.click();
      await pauseBtn.waitFor({ state: 'visible', timeout: 15000 });
    }

    await page.getByText('Water Plant Clearwell', { exact: false }).first().waitFor({ state: 'visible', timeout: 15000 });
    await pauseBtn.waitFor({ state: 'visible', timeout: 15000 });
    await waitForSettle(page, 1200);
    await page.evaluate(() => window.scrollTo(0, 0));
    results.push(await capturePng(page, 'airlock-live-glass-active.png'));

    // 3. Click 'Pause Safely (Soft-Freeze)' and capture airlock-live-glass-frozen.png
    console.log('Clicking Pause Safely (Soft-Freeze)...');
    await pauseBtn.click();
    await page.getByText(/Process Frozen|Input Locked Safe/i).first().waitFor({ state: 'visible', timeout: 15000 });
    await waitForSettle(page, 1200);
    await page.evaluate(() => window.scrollTo(0, 0));
    results.push(await capturePng(page, 'airlock-live-glass-frozen.png'));

    // 4b. Navigate to /graph -> airlock-access-map.png
    console.log('Navigating to /graph...');
    await page.goto(`${DEMO_BASE}/graph`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.locator('.react-flow, svg').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    await waitForSettle(page, 1400);
    const fitViewBtn = page.locator('.react-flow__controls-fitview').first();
    if (await fitViewBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await fitViewBtn.click();
      await page.waitForTimeout(800);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    results.push(await capturePng(page, 'airlock-access-map.png'));

    // 4c. Navigate to /workspace -> airlock-machines.png
    console.log('Navigating to /workspace...');
    await page.goto(`${DEMO_BASE}/workspace`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForSettle(page, 1400);
    await page.evaluate(() => window.scrollTo(0, 0));
    results.push(await capturePng(page, 'airlock-machines.png'));

    await demoContext.close();

    // 4a. Evidence Binder (/audits) requires admin/auditor role (Approver does not have audits:read)
    console.log('Signing in as System Admin for /audits Evidence Binder...');
    const adminContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    const adminPage = await adminContext.newPage();
    await adminPage.goto(`${DEMO_BASE}/login`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitForSettle(adminPage, 600);
    const adminBtn = adminPage.locator('button', { hasText: /System Admin/i }).first();
    if (await adminBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
      console.log('Clicking 1-click System Admin demo sign-in button...');
      await adminBtn.click();
    } else {
      await adminPage.locator('input[name="username"], input[autocomplete="username"], input[type="text"]').first().fill('admin');
      await adminPage.locator('input[name="password"], input[type="password"]').first().fill('AirlockAdmin!2026');
      await adminPage.locator('button[type="submit"]').first().click();
    }
    await adminPage.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 25000 });
    await waitForSettle(adminPage, 800);

    console.log('Navigating to /audits...');
    await adminPage.goto(`${DEMO_BASE}/audits`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await adminPage.getByText(/Tamper-Evident|Audit|NERC CIP|Verify Chain/i).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    await waitForSettle(adminPage, 1400);
    await adminPage.evaluate(() => window.scrollTo(0, 0));
    results.push(await capturePng(adminPage, 'airlock-evidence-binder.png'));
    await adminContext.close();

    // 5. Public product heroes
    const publicSites = [
      { url: 'https://airlock.eigenia.nl/solutions', file: 'site-airlock-hero.png' },
      { url: 'https://grid.eigenia.nl', file: 'site-grid-hero.png' },
      { url: 'https://factory.eigenia.nl', file: 'site-factory-hero.png' },
      { url: 'https://water.eigenia.nl', file: 'site-water-hero.png' },
    ];

    const pubContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 2,
    });
    const pubPage = await pubContext.newPage();

    for (const site of publicSites) {
      console.log(`Navigating to ${site.url}...`);
      await pubPage.goto(site.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await pubPage.locator('h1').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
      await waitForSettle(pubPage, 1200);
      await pubPage.evaluate(() => window.scrollTo(0, 0));
      results.push(await capturePng(pubPage, site.file));
    }

    await pubContext.close();

    console.log('\n=== SUMMARY ===');
    for (const r of results) {
      console.log(`${r.filename}: ${r.path} (${r.size} bytes)`);
    }
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
