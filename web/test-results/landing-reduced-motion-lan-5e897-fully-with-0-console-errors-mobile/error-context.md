# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: landing.spec.ts >> reduced motion >> landing renders fully with 0 console errors
- Location: e2e/landing.spec.ts:115:3

# Error details

```
Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:4191/
Call log:
  - navigating to "http://127.0.0.1:4191/", waiting until "load"

```

# Test source

```ts
  21  |     if (body?.method === 'eth_blockNumber') {
  22  |       return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: '0xa6ee51' }) });
  23  |     }
  24  |     return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: 1, result: encoded }) });
  25  |   });
  26  | }
  27  | 
  28  | function mockRestEmpty(page: Page) {
  29  |   return page.route('**/rest/**', async (route) => {
  30  |     const url = route.request().url();
  31  |     if (url.includes('/grants/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ grants: [] }) });
  32  |     if (url.includes('/evm_window/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ found: false, live: false }) });
  33  |     if (url.includes('/evm_delegation_consent/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ found: false, live: false, nonce: '17' }) });
  34  |     return route.fulfill({
  35  |       status: 200, contentType: 'application/json',
  36  |       body: JSON.stringify({ account: { address: SAMPLE_BECH, algorithm_id: 1, algorithm_name: 'dilithium5', key_type: 'hybrid', possession_proven: true, public_key: '', classical_key_source: 'stored' } }),
  37  |     });
  38  |   });
  39  | }
  40  | 
  41  | test.describe('landing', () => {
  42  |   test('renders hero, bytefield, strip, proof and CTA', async ({ page }) => {
  43  |     const errors: string[] = [];
  44  |     page.on('pageerror', (e) => errors.push(e.message));
  45  |     page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  46  |     await mockChain(page, true);
  47  |     await mockRestEmpty(page);
  48  |     await page.goto('/?nolenis');
  49  |     await expect(page.getByRole('heading', { name: 'Turn the key. Prove it.' })).toBeVisible();
  50  |     await expect(page.getByTestId('bytefield')).toBeVisible();
  51  |     await expect(page.getByTestId('hero-live-line')).toContainText('Diana testnet');
  52  |     // The strip numbers count up from 0 only once 60% in view (see Count in
  53  |     // bits.tsx), and toContainText does not scroll — scroll the strip into
  54  |     // view first, as a real visitor would, then let the 1.6s count-up finish.
  55  |     await page.getByTestId('strip-legacy').scrollIntoViewIfNeeded();
  56  |     await expect(page.getByTestId('strip-legacy')).toContainText('17');
  57  |     await expect(page.getByTestId('strip-legacy')).toContainText('190');
  58  |     await expect(page.getByTestId('terminal-log')).toBeVisible();
  59  |     await expect(page.getByTestId('cli-receipt')).toBeVisible();
  60  |     await expect(page.getByText('Check an address. See the proof.')).toBeVisible();
  61  |     // Every asserted string above rendered; no console/page errors.
  62  |     expect(errors).toEqual([]);
  63  |   });
  64  | 
  65  |   test('mobile 390px has no horizontal overflow', async ({ page }) => {
  66  |     await mockChain(page, true);
  67  |     await mockRestEmpty(page);
  68  |     await page.goto('/?nolenis');
  69  |     const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  70  |     expect(overflow).toBeLessThanOrEqual(1);
  71  |   });
  72  | });
  73  | 
  74  | test.describe('/app flow with mocked chain', () => {
  75  |   test('proven sample address shows true + gate would accept', async ({ page }) => {
  76  |     await mockChain(page, true);
  77  |     await mockRestEmpty(page);
  78  |     await page.goto('/app?nolenis');
  79  |     await page.getByTestId('address-input').fill(SAMPLE_HEX);
  80  |     await page.getByTestId('check-button').click();
  81  |     await expect(page.getByTestId('status-proven')).toHaveText('true');
  82  |     await expect(page.getByTestId('status-pubkey-len')).toHaveText('2592 bytes');
  83  |     await expect(page.getByTestId('status-verdict')).toContainText('Proven key');
  84  |     await expect(page.getByTestId('popgate-verdict')).toContainText('Gate would accept');
  85  |   });
  86  | 
  87  |   test('legacy address shows false + upgrade panel', async ({ page }) => {
  88  |     await mockChain(page, false);
  89  |     await mockRestEmpty(page);
  90  |     await page.goto('/app?nolenis');
  91  |     await page.getByTestId('address-input').fill(SAMPLE_HEX);
  92  |     await page.getByTestId('check-button').click();
  93  |     await expect(page.getByTestId('status-proven')).toHaveText('false');
  94  |     await expect(page.getByTestId('status-verdict')).toContainText('Legacy key');
  95  |     await expect(page.getByTestId('upgrade-panel')).toContainText('Rotation closes any open EVM window');
  96  |   });
  97  | 
  98  |   test('invalid address is rejected by the form', async ({ page }) => {
  99  |     await page.goto('/app?nolenis');
  100 |     await page.getByTestId('address-input').fill('not an address');
  101 |     await page.getByTestId('check-button').click();
  102 |     await expect(page.getByRole('alert')).toContainText('0x address');
  103 |   });
  104 | 
  105 |   test('deep link /check/:address resolves directly', async ({ page }) => {
  106 |     await mockChain(page, true);
  107 |     await mockRestEmpty(page);
  108 |     await page.goto(`/check/${SAMPLE_HEX}?nolenis`);
  109 |     await expect(page.getByTestId('status-proven')).toHaveText('true');
  110 |   });
  111 | });
  112 | 
  113 | test.describe('reduced motion', () => {
  114 |   test.use({ reducedMotion: 'reduce' });
  115 |   test('landing renders fully with 0 console errors', async ({ page }) => {
  116 |     const errors: string[] = [];
  117 |     page.on('pageerror', (e) => errors.push(e.message));
  118 |     page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  119 |     await mockChain(page, true);
  120 |     await mockRestEmpty(page);
> 121 |     await page.goto('/');
      |                ^ Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:4191/
  122 |     await expect(page.getByRole('heading', { name: 'Turn the key. Prove it.' })).toBeVisible();
  123 |     await expect(page.getByTestId('bytefield')).toBeVisible();
  124 |     await expect(page.getByTestId('cli-receipt')).toBeVisible();
  125 |     expect(errors).toEqual([]);
  126 |   });
  127 | });
  128 | 
```