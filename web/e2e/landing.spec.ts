import { expect, test, type Page } from '@playwright/test';
import { ethers } from 'ethers';
import { POPGATE_ADDRESS, REGISTRY_ADDRESS } from '../src/config';

const SAMPLE_HEX = '0x4fd1348f5156eb49bd5d4511765317677e3795cc';
const SAMPLE_BECH = 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu';

const IFACE = new ethers.Interface([
  'function pqcKeyStatus(address) returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)',
]);
const GATE_IFACE = new ethers.Interface(['function isProven(address) returns (bool)']);
const REGISTRY_IFACE = new ethers.Interface(['function upgradeCount() returns (uint256)']);

function provenKeyHex(): string {
  // 2,592 zero bytes stand in for the key in the mocked chain response;
  // the length (the property under test) is exact.
  return '0x' + 'ab'.repeat(2592);
}

/** Route the mocked eth_call by its `to` address, like the real node:
 *  precompile → pqcKeyStatus 4-tuple, PopGate → isProven bool, Registry →
 *  upgradeCount uint (1). A single catch-all encoding would silently pass
 *  the wrong shape to the gate/counter reads. */
function mockChain(page: Page, proven: boolean) {
  const statusEncoded = IFACE.encodeFunctionResult('pqcKeyStatus', [true, 1, provenKeyHex(), proven]);
  const gateEncoded = GATE_IFACE.encodeFunctionResult('isProven', [proven]);
  const countEncoded = REGISTRY_IFACE.encodeFunctionResult('upgradeCount', [1]);
  return page.route('https://evm-testnet.qore.host/**', async (route) => {
    const body = route.request().postDataJSON() as { method?: string; params?: { to?: string }[] };
    if (body?.method === 'eth_blockNumber') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0xa6ee51' }) });
    }
    const to = body?.params?.[0]?.to?.toLowerCase();
    const result =
      to === POPGATE_ADDRESS.toLowerCase() ? gateEncoded
      : to === REGISTRY_ADDRESS.toLowerCase() ? countEncoded
      : statusEncoded;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: 1, result }) });
  });
}

function mockRestEmpty(page: Page) {
  return page.route('**/rest/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/grants/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ grants: [] }) });
    if (url.includes('/evm_window/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ found: false, live: false }) });
    if (url.includes('/evm_delegation_consent/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ found: false, live: false, nonce: '17' }) });
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ account: { address: SAMPLE_BECH, algorithm_id: 1, algorithm_name: 'dilithium5', key_type: 'hybrid', possession_proven: true, public_key: '', classical_key_source: 'stored' } }),
    });
  });
}

function mockHealth(page: Page) {
  return page.route('**/health', async (route) => {
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, service: 'rekey-rest-proxy' }) });
  });
}

test.describe('landing', () => {
  test('renders the rotation timeline: opening, dark stage, proof wall, receipt, closing', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await mockChain(page, true);
    await mockRestEmpty(page);
    await mockHealth(page);
    await page.goto('/?nolenis');
    await expect(page.getByRole('heading', { name: 'An app won\'t let me in with my old account. I want to check the key, see the proof, and record the fix.' })).toBeVisible();
    // The hero H1 is plain text: fully visible on the first paint, no rise
    // masks hiding words mid-animation.
    await expect(page.locator('.rk-opening h1 .rk-rise-mask')).toHaveCount(0);
    await expect(page.getByTestId('hero-live-line')).toContainText('Diana testnet');
    // Hero diagram: interactive, three steps. Initial state is Rejected.
    await expect(page.getByTestId('hero-diagram')).toBeVisible();
    await expect(page.getByTestId('hero-step-1')).toHaveAttribute('aria-current', 'step');
    await expect(page.getByTestId('hero-reject-reason')).toContainText('without a proof of possession');
    await expect(page.getByTestId('hero-gate-old')).toHaveAttribute('data-open', 'false');
    await expect(page.getByTestId('hero-gate-new')).toHaveAttribute('data-open', 'false');
    // The new key's gate never reads "closed" while the key is labelled
    // fully protected: before rotation it opens on rotation, after it open.
    await expect(page.getByTestId('hero-gate-new')).toContainText('opens on rotation');
    // Step buttons render their full text — no clipping mid-word.
    await expect(page.getByTestId('hero-step-2')).toContainText('the new key is born');
    await expect(page.getByTestId('hero-step-3')).toContainText('fully protected');
    await expect(page.getByTestId('hero-rotate-button')).toContainText('Rotate key');
    // Rotate: the old key shatters, the new key is born, the gate opens.
    await page.getByTestId('hero-rotate-button').click();
    await expect(page.getByTestId('hero-rotate-button')).toBeDisabled();
    await expect(page.getByTestId('hero-step-3')).toHaveAttribute('aria-current', 'step', { timeout: 8000 });
    await expect(page.getByTestId('hero-stamp')).toBeVisible();
    await expect(page.getByTestId('hero-gate-new')).toHaveAttribute('data-open', 'true');
    await expect(page.getByTestId('hero-gate-new')).toContainText('gate: open');
    await expect(page.getByTestId('hero-status')).toContainText('proven');
    await expect(page.getByTestId('hero-diagram')).toContainText('possessionProven: true');
    await expect(page.getByTestId('hero-diagram')).toContainText('322794CE');
    // Back to step 1: the rejection state returns.
    await page.getByTestId('hero-step-1').click();
    await expect(page.getByTestId('hero-step-1')).toHaveAttribute('aria-current', 'step');
    await expect(page.getByTestId('hero-reject-reason')).toBeVisible();
    // Jump to step 3: the proven state appears at once (no animation wait).
    await page.getByTestId('hero-step-3').click();
    await expect(page.getByTestId('hero-stamp')).toBeVisible();
    await expect(page.getByTestId('hero-gate-new')).toHaveAttribute('data-open', 'true');
    // Strip: the real numbers are final on first paint (Count no longer
    // starts at 0), so the sample reads 17 of 190 the moment it is seen —
    // never a mid-flight intermediate like 8 of 90.
    await page.getByTestId('strip-legacy').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('strip-legacy')).toContainText('17 of 190');
    await expect(page.getByTestId('strip-bytes')).toContainText('2,592');
    await expect(page.getByTestId('strip-sig')).toContainText('4,627');
    await page.getByTestId('strip-counter').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('strip-counter')).toContainText('1');
    // Timeline: two scenes, each a different composition.
    await expect(page.getByRole('heading', { name: 'The rotation, in two scenes.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'The old key shatters.' })).toBeVisible();
    await page.getByTestId('scene1-sample').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('scene1-sample')).toContainText('17');
    await expect(page.getByTestId('scene1-sample')).toContainText('190');
    // The dark stage: the brass key turns, the 2,592 real bytes reveal —
    // the field is ~full the moment the section enters view, never blank.
    await page.getByTestId('dark-stage').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('keyturn')).toBeVisible();
    await expect(page.getByTestId('bytefield')).toBeVisible();
    const fieldBox = await page.getByTestId('bytefield').boundingBox();
    expect(fieldBox?.height).toBeGreaterThan(300);
    await expect(page.getByRole('heading', { name: 'The new key, byte by byte.' })).toBeVisible();
    // Scene 2: the live registry counter counts up.
    await expect(page.getByRole('heading', { name: 'Proven.' })).toBeVisible();
    await page.getByTestId('scene2-counter').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('scene2-counter')).toContainText('1');
    // Proof wall: registry counter reads live from the mocked chain (1);
    // the proxy block reads live from the mocked /health.
    await page.getByTestId('proof-wall').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('registry-counter')).toContainText('1');
    await expect(page.getByTestId('registry-counter')).toContainText('account upgraded');
    await expect(page.getByTestId('proxy-status')).toContainText('Live');
    await expect(page.getByTestId('terminal-log')).toContainText('PROVEN — key is registered with proof of possession.');
    await expect(page.getByTestId('cli-receipt')).toContainText('Rotation broadcast. Tx hash: 322794CE');
    // The closing headline is unique on the page now that the appstrip is gone.
    await expect(page.getByText('Check an address. See the proof.')).toBeVisible();
    // Every asserted string above rendered; no console/page errors.
    expect(errors).toEqual([]);
  });

  test('mobile 390px has no horizontal overflow', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/?nolenis');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test.describe('/app flow with mocked chain', () => {
  test('proven sample address shows true + gate would accept', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis');
    await page.getByTestId('app-tab-check-key').click();
    await page.getByTestId('address-input').fill(SAMPLE_HEX);
    await page.getByTestId('check-button').click();
    await expect(page.getByTestId('status-proven')).toHaveText('true');
    await expect(page.getByTestId('status-pubkey-len')).toHaveText('2592 bytes');
    await expect(page.getByTestId('status-verdict')).toContainText('Proven key');
    await expect(page.getByTestId('popgate-verdict')).toContainText('Gate accepts');
  });

  test('legacy address shows false + upgrade panel', async ({ page }) => {
    await mockChain(page, false);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis');
    await page.getByTestId('app-tab-check-key').click();
    await page.getByTestId('address-input').fill(SAMPLE_HEX);
    await page.getByTestId('check-button').click();
    await expect(page.getByTestId('status-proven')).toHaveText('false');
    await expect(page.getByTestId('status-verdict')).toContainText('Legacy key');
    await page.getByTestId('app-tab-rotate').click();
    await expect(page.getByTestId('upgrade-panel')).toContainText('Rotation closes any open EVM window');
  });

  test('counter shows the snapshot value when the chain read fails', async ({ page }) => {
    // Every evm-testnet call fails: the counter must show the committed
    // snapshot (1, labelled Recorded snapshot), never a bare dash next
    // to a Live tag.
    await page.route('https://evm-testnet.qore.host/**', (route) => route.abort('failed'));
    await page.goto('/app?nolenis#proof');
    await expect(page.getByTestId('registry-counter')).toHaveText('1', { timeout: 15000 });
    await expect(page.getByText('Recorded snapshot')).toBeVisible();
  });

  test('invalid address is rejected by the form', async ({ page }) => {
    await page.goto('/app?nolenis');
    await page.getByTestId('app-tab-check-key').click();
    await page.getByTestId('address-input').fill('not an address');
    await page.getByTestId('check-button').click();
    await expect(page.getByRole('alert')).toContainText('0x address');
  });

  test('deep link /check/:address resolves directly', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto(`/check/${SAMPLE_HEX}?nolenis`);
    await expect(page.getByTestId('status-proven')).toHaveText('true');
  });

  test('/app has no horizontal overflow once the status, gate and upgrade panel render', async ({ page }) => {
    // Regression: the CLI <pre> inside the upgrade grid used to force its
    // <li> (and the whole page) to 665px on a 390px viewport. Runs at
    // 1280px on desktop and 390px on the mobile project. Each tab is
    // checked on its own — only the active panel is visible.
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis');
    await page.getByTestId('app-tab-check-key').click();
    await page.getByTestId('address-input').fill(SAMPLE_HEX);
    await page.getByTestId('check-button').click();
    await expect(page.getByTestId('status-result')).toBeVisible();
    let overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.getByTestId('app-tab-rotate').click();
    await expect(page.getByTestId('upgrade-panel')).toBeVisible();
    overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    await page.getByTestId('app-tab-proof').click();
    await expect(page.getByTestId('proof-band')).toBeVisible();
    overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
});

test.describe('/app tabs', () => {
  test('Overview is the default tab: stepper and start-here visible, other panels hidden', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis');
    await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('flow-stepper')).toBeVisible();
    await expect(page.getByTestId('start-here')).toBeVisible();
    await expect(page.getByTestId('status-check')).toBeHidden();
    await expect(page.getByTestId('upgrade-panel')).toBeHidden();
    await expect(page.getByTestId('proof-band')).toBeHidden();
  });

  test('clicking a tab shows only its panel and writes its hash', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis');
    await page.getByRole('tab', { name: 'Proof' }).click();
    await expect(page.getByTestId('proof-band')).toBeVisible();
    await expect(page.getByTestId('flow-stepper')).toBeHidden();
    await expect(page.getByTestId('status-check')).toBeHidden();
    await expect(page.url()).toContain('#proof');
    await page.getByRole('tab', { name: 'Questions' }).click();
    await expect(page.getByText('Questions a sceptic asks.')).toBeVisible();
    await expect(page.url()).toContain('#questions');
  });

  test('deep links open their tab: #check-key, #rotate, #proof, #questions', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis#check-key');
    await expect(page.getByTestId('status-check')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Check a key' })).toHaveAttribute('aria-selected', 'true');
    await page.goto('/app?nolenis#rotate');
    await expect(page.getByTestId('upgrade-panel')).toBeVisible();
    await page.goto('/app?nolenis#proof');
    await expect(page.getByTestId('proof-band')).toBeVisible();
    await expect(page.getByTestId('registry-counter')).toBeVisible();
    await page.goto('/app?nolenis#questions');
    await expect(page.getByText('Questions a sceptic asks.')).toBeVisible();
  });

  test('back and forward move between tabs', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis');
    await page.getByRole('tab', { name: 'Rotate' }).click();
    await expect(page.getByTestId('upgrade-panel')).toBeVisible();
    await page.getByRole('tab', { name: 'Proof' }).click();
    await expect(page.getByTestId('proof-band')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('upgrade-panel')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Rotate' })).toHaveAttribute('aria-selected', 'true');
    await page.goForward();
    await expect(page.getByTestId('proof-band')).toBeVisible();
  });

  test('a flow-step link jumps to its tab', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis');
    await page.getByTestId('flow-step-proof').click();
    await expect(page.getByTestId('proof-band')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Proof' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.url()).toContain('#proof');
  });

  test('arrow keys move between tabs', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis');
    await page.getByRole('tab', { name: 'Check a key' }).click();
    await page.getByRole('tab', { name: 'Check a key' }).press('ArrowRight');
    await expect(page.getByRole('tab', { name: 'Rotate' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('upgrade-panel')).toBeVisible();
    await page.getByRole('tab', { name: 'Rotate' }).press('ArrowLeft');
    await expect(page.getByRole('tab', { name: 'Check a key' })).toHaveAttribute('aria-selected', 'true');
  });

  test('/check/:address opens the Check tab directly', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto(`/check/${SAMPLE_HEX}?nolenis`);
    await expect(page.getByTestId('status-check')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Check a key' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('status-proven')).toHaveText('true');
  });

  test('the tab bar is sticky while scrolling the Proof tab', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis#proof');
    await expect(page.getByTestId('proof-band')).toBeVisible();
    const info = await page.evaluate(() => {
      const el = document.querySelector('[role="tablist"]') as HTMLElement;
      window.scrollTo(0, document.documentElement.scrollHeight);
      return {
        position: getComputedStyle(el).position,
        scrollable: document.documentElement.scrollHeight > window.innerHeight,
      };
    });
    expect(info.position).toBe('sticky');
    if (info.scrollable) {
      await page.waitForTimeout(300);
      const top = await page.getByRole('tablist').evaluate((el) => el.getBoundingClientRect().top);
      expect(top).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('deep-link tab visibility at 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // Regression: on a cold deep-link load the tab bar kept its scroll
  // offset of 0, so the last tab sat fully off-screen to the right
  // (Questions measured at x=443–559 in a 390px viewport). The active
  // tab must scroll itself into view on load, not only on click.
  test('cold load of /app#questions keeps the Questions tab fully in view', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis#questions');
    await expect(page.getByRole('tab', { name: 'Questions' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('Questions a sceptic asks.')).toBeVisible();
    const box = await page.getByRole('tab', { name: 'Questions' }).boundingBox();
    const vw = page.viewportSize()?.width ?? 390;
    expect(box).not.toBeNull();
    // ±1px tolerance: the scroll lands on a sub-pixel boundary.
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(vw + 1);
  });

  test('cold load of /app#proof keeps the Proof tab fully in view', async ({ page }) => {
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis#proof');
    await expect(page.getByRole('tab', { name: 'Proof' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('proof-band')).toBeVisible();
    const box = await page.getByRole('tab', { name: 'Proof' }).boundingBox();
    const vw = page.viewportSize()?.width ?? 390;
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(-1);
    expect(box!.x + box!.width).toBeLessThanOrEqual(vw + 1);
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('landing renders fully with 0 console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'An app won\'t let me in with my old account. I want to check the key, see the proof, and record the fix.' })).toBeVisible();
    await expect(page.getByTestId('hero-diagram')).toBeVisible();
    await expect(page.getByTestId('hero-reject-reason')).toContainText('without a proof of possession');
    await expect(page.getByTestId('hero-rotate-button')).toContainText('Rotate key');
    await page.getByTestId('dark-stage').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('keyturn')).toBeVisible();
    await expect(page.getByTestId('bytefield')).toBeVisible();
    await expect(page.getByTestId('cli-receipt')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
