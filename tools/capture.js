/**
 * capture.js — deterministic screenshots of every page in the built DAWRA TN SPA.
 *
 * The in-app browser screenshot service kept returning stale frames, so the
 * deck/report images are produced headlessly with Playwright (system Edge).
 * Every capture is paired with a DOM assertion: if the expected content is
 * not on the page, the screenshot is rejected instead of silently shipping
 * the wrong image.
 *
 * Usage:  node capture.js            (writes ../screenshots/*.png + .txt)
 */
const path = require('path');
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

  const report = [];

  async function shot(name, expect) {
    const visible = await page.getByText(expect, { exact: false }).first().isVisible().catch(() => false);
    const h1 = await page.locator('h1, h3').first().textContent().catch(() => '');
    if (!visible) {
      report.push(`REJECT ${name} — expected text not visible: "${expect}" (heading: "${h1}")`);
      return false;
    }
    const file = path.join(OUT, `${name}.png`);
    await page.screenshot({ path: file });
    // sidecar: what the page actually said at capture time — lets the deck
    // cite verified content without trusting any image viewer
    const text = (await page.innerText('body').catch(() => '')).replace(/\n{3,}/g, '\n\n');
    require('fs').writeFileSync(file.replace(/\.png$/, '.txt'), text, 'utf8');
    report.push(`OK ${name} — heading: "${(h1 || '').trim().slice(0, 60)}"`);
    return true;
  }

  async function go(url, wait = 1100) {
    await page.goto(`${BASE}${url}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(wait);
  }

  // 1 — public pages (fresh session, nothing authenticated yet)
  await go('/login', 600);
  await shot('01-login', 'Sign in to Dawra TN');

  await go('/register', 600);
  await shot('13-register', 'Create your business account');

  // sign in through the real form
  await go('/login', 400);
  await page.fill('input[type="email"], input[name="email"]', EMAIL);
  await page.fill('input[type="password"], input[name="password"]', PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/dashboard', { timeout: 15000 });

  // 2 — optimizer: build + run a real 3-stop route so the result panel & saved
  //     route are present everywhere else in the capture sequence
  await go('/optimizer', 1000);
  await page.click('text=Select first 3');
  await page.click('button:has-text("Optimise 3 stops")');
  await page.waitForSelector('.toast.success', { timeout: 20000 });
  await page.waitForTimeout(1200);
  await shot('04-optimizer-result', 'Distance saved');

  // 3 — dashboard & all remaining pages
  await go('/dashboard', 1400);
  await shot('02-dashboard', 'On-time rate');

  await go('/orders', 1000);
  await shot('03-orders', 'Total orders');

  await page.locator('button:has-text("Open")').first().click();
  await page.waitForURL('**/orders/*', { timeout: 10000 });
  await page.waitForTimeout(900);
  await shot('12-order-detail', 'Order detail');

  for (const p of [
    { name: '05-ai-predictions', url: '/predictions', expect: 'delay risk' },
    { name: '08-schedule', url: '/schedule', expect: 'Planning rules' },
    { name: '09-tracking', url: '/tracking', expect: 'Delivery tracking' },
    { name: '10-historical-data', url: '/history', expect: 'Data provenance' },
    { name: '07-analytics', url: '/analytics', expect: 'Success rate' },
    { name: '06-development-journey', url: '/journey', expect: 'Pitstop' },
    { name: '11-settings', url: '/settings', expect: 'Your profile' },
  ]) {
    await go(p.url, 1200);
    await shot(p.name, p.expect);
  }

  await browser.close();

  console.log(report.join('\n'));
  console.log(`\nconsole errors: ${errors.length}`);
  if (errors.length) console.log(errors.slice(0, 8).join('\n'));
  const rejected = report.filter((r) => r.startsWith('REJECT')).length;
  process.exit(rejected || errors.length ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
