/**
 * capture_05.js — one-off: re-capture only 05-ai-predictions after a UI text
 * change. Runs the same login + DOM assertion as capture.js but skips the
 * optimizer, so the dashboard's "km est. saved" figure (and therefore the
 * deck caption) is not shifted by an extra persisted route.
 *
 * Usage:  node capture_05.js
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const BASE = 'http://127.0.0.1:4000';
const OUT = path.join(__dirname, '..', 'screenshots');
const EMAIL = 'admin@dawra.tn';
const PASS = 'Dawra@2026';

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await browser.newContext({
    viewport: { width: 1600, height: 900 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.fill('input[type="email"], input[name="email"]', EMAIL);
  await page.fill('input[type="password"], input[name="password"]', PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/dashboard', { timeout: 15000 });

  await page.goto(`${BASE}/predictions`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const expect = 'delay risk';
  const visible = await page.getByText(expect, { exact: false }).first().isVisible().catch(() => false);
  if (!visible) {
    console.log(`REJECT 05-ai-predictions — expected text not visible: "${expect}"`);
    await browser.close();
    process.exit(1);
  }
  const file = path.join(OUT, '05-ai-predictions.png');
  await page.screenshot({ path: file });
  const text = (await page.innerText('body').catch(() => '')).replace(/\n{3,}/g, '\n\n');
  fs.writeFileSync(file.replace(/\.png$/, '.txt'), text, 'utf8');
  console.log('OK 05-ai-predictions recaptured');
  console.log(`console errors: ${errors.length}`);
  await browser.close();
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(2); });
