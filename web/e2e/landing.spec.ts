import { expect, test, type Page } from '@playwright/test';
import { ethers } from 'ethers';

const SAMPLE_HEX = '0x4fd1348f5156eb49bd5d4511765317677e3795cc';
const SAMPLE_BECH = 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu';

const IFACE = new ethers.Interface([
  'function pqcKeyStatus(address) returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)',
]);

function provenKeyHex(): string {
  // 2,592 zero bytes stand in for the key in the mocked chain response;
  // the length (the property under test) is exact.
  return '0x' + 'ab'.repeat(2592);
}

function mockChain(page: Page, proven: boolean) {
  const encoded = IFACE.encodeFunctionResult('pqcKeyStatus', [true, 1, provenKeyHex(), proven]);
  return page.route('https://evm-testnet.qore.host/**', async (route) => {
    const body = route.request().postDataJSON() as { method?: string };
    if (body?.method === 'eth_blockNumber') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0xa6ee51' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: encoded }) });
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

test.describe('landing', () => {
  test('renders hero, bytefield, strip, proof and CTA', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await mockChain(page, true);
    await mockRestEmpty(page);
    await page.goto('/?nolenis');
    await expect(page.getByRole('heading', { name: 'Turn the key. Prove it.' })).toBeVisible();
    await expect(page.getByTestId('bytefield')).toBeVisible();
    await expect(page.getByTestId('hero-live-line')).toContainText('Diana testnet');
    // The strip numbers count up from 0 only once 60% in view (see Count in
    // bits.tsx), and toContainText does not scroll — scroll the strip into
    // view first, as a real visitor would, then let the 1.6s count-up finish.
    await page.getByTestId('strip-legacy').scrollIntoViewIfNeeded();
    await expect(page.getByTestId('strip-legacy')).toContainText('17');
    await expect(page.getByTestId('strip-legacy')).toContainText('190');
    await expect(page.getByTestId('terminal-log')).toBeVisible();
    await expect(page.getByTestId('cli-receipt')).toBeVisible();
    // Scoped to the appstrip: the same headline also heads the closing
    // section (Closing.tsx), so a page-wide getByText is ambiguous.
    await expect(page.locator('#app-preview').getByText('Check an address. See the proof.')).toBeVisible();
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
    await page.getByTestId('address-input').fill(SAMPLE_HEX);
    await page.getByTestId('check-button').click();
    await expect(page.getByTestId('status-proven')).toHaveText('true');
    await expect(page.getByTestId('status-pubkey-len')).toHaveText('2592 bytes');
    await expect(page.getByTestId('status-verdict')).toContainText('Proven key');
    await expect(page.getByTestId('popgate-verdict')).toContainText('Gate would accept');
  });

  test('legacy address shows false + upgrade panel', async ({ page }) => {
    await mockChain(page, false);
    await mockRestEmpty(page);
    await page.goto('/app?nolenis');
    await page.getByTestId('address-input').fill(SAMPLE_HEX);
    await page.getByTestId('check-button').click();
    await expect(page.getByTestId('status-proven')).toHaveText('false');
    await expect(page.getByTestId('status-verdict')).toContainText('Legacy key');
    await expect(page.getByTestId('upgrade-panel')).toContainText('Rotation closes any open EVM window');
  });

  test('invalid address is rejected by the form', async ({ page }) => {
    await page.goto('/app?nolenis');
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
    await expect(page.getByRole('heading', { name: 'Turn the key. Prove it.' })).toBeVisible();
    await expect(page.getByTestId('bytefield')).toBeVisible();
    await expect(page.getByTestId('cli-receipt')).toBeVisible();
    expect(errors).toEqual([]);
  });
});
