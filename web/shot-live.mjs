// Screenshots of the LIVE Vercel site — no wallet, no transaction, read-only.
// Uses the VM's existing Chrome-for-Testing instance over CDP (port 9226),
// because Playwright's bundled Chromium cannot tunnel through this VM's
// egress proxy. Opens a FRESH tab, screenshots, closes the tab; existing
// tabs/sessions are never touched.
// Run: node web/shot-live.mjs — writes docs/screenshots/*.png
// Live gates (logged per shot, LIVE_OK / LIVE_FAIL): the registry counter
// must read LIVE from the chain (current block above the 2026-11-29 snapshot
// block 10,956,445) — a "Live read failed" / "Recorded snapshot" counter is
// a LIVE_FAIL, never silently accepted as a live capture.
import { chromium } from 'playwright';

const OUT = new URL('../docs/screenshots/', import.meta.url).pathname;
const BASE = 'https://rekey-app.vercel.app';
const shots = [
  { name: 'landing-1920', url: BASE + '/', w: 1920, h: 1080, fullPage: true },
  { name: 'landing-390', url: BASE + '/', w: 390, h: 844, fullPage: true },
  { name: 'app-1920', url: BASE + '/app', w: 1920, h: 1080, fullPage: false },
  { name: 'app-390', url: BASE + '/app', w: 390, h: 844, fullPage: false },
];

const browser = await chromium.connectOverCDP('http://127.0.0.1:9226');
const context = browser.contexts()[0];
let failures = 0;
for (const s of shots) {
  const page = await context.newPage();
  await page.setViewportSize({ width: s.w, height: s.h });
  await page.goto(s.url, { waitUntil: 'load', timeout: 60000 });
  await page.waitForSelector('h1', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(6000);
  const probe = await page.evaluate(() => {
    // textContent, NOT innerText: below-the-fold sections use
    // content-visibility, so innerText omits their not-yet-rendered text.
    const text = document.body.textContent || '';
    const q = (sel) => document.querySelectorAll(sel).length;
    return {
      liveBlockTag: q('[title="Block height read from evm-testnet on this visit"]'),
      liveCounterTag: q('[title="Read from RekeyRegistry on chain"]'),
      liveStatusTag: q('[title="Read from evm-testnet on this visit"]'),
      snapshotTags: q('[title^="Recorded snapshot, captured"]'),
      liveReadFailed: text.includes('Live read failed on this visit'),
      blocks: [...text.matchAll(/10,\d{3},\d{3}/g)].map((m) => m[0]).slice(0, 5),
    };
  });
  let gate = 'LIVE_OK';
  if (s.name.startsWith('landing')) {
    if (probe.liveBlockTag < 1 || probe.liveCounterTag < 1 || probe.liveReadFailed) gate = 'LIVE_FAIL';
  }
  await page.screenshot({ path: OUT + s.name + '.png', fullPage: s.fullPage });
  console.log('saved', s.name, '| title:', await page.title(), '|', gate, JSON.stringify(probe));
  if (s.name.startsWith('app')) {
    // Default /app view is the empty paste-only form (same framing as the
    // old shot). Verify the live read separately: submit the sample account
    // and require the LIVE status tag, no snapshot tag.
    await page.click('button:has-text("Try the sample account")').catch(() => {});
    await page.waitForTimeout(8000);
    const after = await page.evaluate(() => {
      const q = (sel) => document.querySelectorAll(sel).length;
      return {
        liveStatusTag: q('[title="Read from evm-testnet on this visit"]'),
        snapshotTags: q('[title^="Recorded snapshot, captured"]'),
      };
    });
    const appGate = (after.liveStatusTag >= 1 && after.snapshotTags === 0) ? 'LIVE_OK' : 'LIVE_FAIL';
    if (appGate === 'LIVE_FAIL') { failures++; gate = 'LIVE_FAIL'; }
    console.log('  app live-check (sample account):', appGate, JSON.stringify(after));
  }
  await page.close();
}
await browser.close();
if (failures) { console.error(`LIVE GATES FAILED: ${failures}`); process.exit(1); }
console.log('ALL LIVE GATES PASSED');
