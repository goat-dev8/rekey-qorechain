// Compact README tiles of the LIVE Vercel site — viewport shots + tight
// element crops, no tall full-page shots, no mobile shots. Read-only: no
// wallet, no transaction. Uses the VM's Chrome over CDP (port from
// REKEY_CDP, default 9222), because Playwright's bundled Chromium cannot
// tunnel through this VM's egress proxy. Opens a FRESH tab per shot and
// closes it; existing tabs/sessions are never touched.
// NOTE: CDP :9226 (the Chrome-for-Testing real-wallet instance) is NOT
// used here — it was launched without --proxy-server and cannot reach the
// internet (ERR_TUNNEL_CONNECTION_FAILED). :9222 is the VM's own Chrome
// (never the user's Chrome) and goes through the local proxy bridge :8888.
// Run: node web/shot-tiles.mjs — writes docs/screenshots/tile-*.png
// (convert to WebP <180KB each with PIL before committing).
// Live gates (logged per shot, LIVE_OK / LIVE_FAIL): the registry counter
// must read LIVE from the chain and the sample-account check must read
// LIVE from evm-testnet — a "Live read failed" / "Recorded snapshot"
// counter is a LIVE_FAIL, never silently accepted as a live capture.
import { chromium } from 'playwright';

const CDP = process.env.REKEY_CDP || 'http://127.0.0.1:9222';
const OUT = new URL('../docs/screenshots/', import.meta.url).pathname;
const BASE = 'https://rekey-app.vercel.app';

const browser = await chromium.connectOverCDP(CDP);
const context = browser.contexts()[0];
let failures = 0;

async function probe(page) {
  return page.evaluate(() => {
    const text = document.body.textContent || '';
    const q = (sel) => document.querySelectorAll(sel).length;
    const counter = document.querySelector('[data-testid="registry-counter"]');
    return {
      liveBlockTag: q('[title="Block height read from evm-testnet on this visit"]'),
      liveCounterTag: q('[title="Read from RekeyRegistry on chain"]'),
      liveStatusTag: q('[title="Read from evm-testnet on this visit"]'),
      snapshotTags: q('[title^="Recorded snapshot, captured"]'),
      liveReadFailed: text.includes('Live read failed on this visit'),
      counterText: counter ? counter.textContent.replace(/\s+/g, ' ').slice(0, 120) : null,
      blocks: [...text.matchAll(/10,\d{3},\d{3}/g)].map((m) => m[0]).slice(0, 5),
      tablist: q('[role="tablist"]'),
    };
  });
}

function gate(p, need) {
  if (p.liveReadFailed || p.snapshotTags > 0) return 'LIVE_FAIL';
  for (const k of need) if (p[k] < 1) return 'LIVE_FAIL';
  return 'LIVE_OK';
}

async function viewportShot(name, url, setup, need) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('h1', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(6000);
  if (setup) await setup(page);
  await page.waitForTimeout(1500);
  const p = await probe(page);
  const g = gate(p, need);
  if (g === 'LIVE_FAIL') failures++;
  await page.screenshot({ path: OUT + name + '.png', fullPage: false });
  console.log('saved', name, '|', g, JSON.stringify(p));
  await page.close();
}

async function elementShot(name, url, selector, need, tab, setup) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('h1', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(6000);
  if (tab) { await page.click(tab); await page.waitForTimeout(2000); }
  if (setup) await setup(page);
  const loc = page.locator(selector);
  await loc.waitFor({ timeout: 30000 });
  await loc.scrollIntoViewIfNeeded();
  await page.waitForTimeout(2500);
  const p = await probe(page);
  const g = gate(p, need);
  if (g === 'LIVE_FAIL') failures++;
  await loc.screenshot({ path: OUT + name + '.png' });
  console.log('saved', name, '|', g, JSON.stringify(p));
  await page.close();
}

// Landing hero — rotation diagram + recorded rotation.
await viewportShot('tile-hero', BASE + '/', null, ['liveBlockTag', 'liveCounterTag']);
// /app is tabbed now (Overview / Check a key / Rotate / Proof / Questions):
// open the tab first, then crop its panel tight.
// /app Check-a-key tab with the sample account — key status read live.
await elementShot('tile-check', BASE + '/app', '#check-key', ['liveStatusTag'], '#tab-check-key', async (page) => {
  await page.click('button:has-text("Try the sample account")').catch(() => {});
  await page.waitForTimeout(8000);
});
await elementShot('tile-rotate', BASE + '/app', '#rotate', ['liveCounterTag'], '#tab-rotate');
await elementShot('tile-proof', BASE + '/app', '[data-testid="proof-band"]', ['liveCounterTag'], '#tab-proof');

await browser.close();
if (failures) { console.error(`LIVE GATES FAILED: ${failures}`); process.exit(1); }
console.log('ALL LIVE GATES PASSED');
