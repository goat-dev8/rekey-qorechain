# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: landing.spec.ts >> landing >> renders hero, bytefield, strip, proof and CTA
- Location: e2e/landing.spec.ts:42:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Check an address. See the proof.')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Check an address. See the proof.') with timeout 5000ms
  - waiting for getByText('Check an address. See the proof.')

```

```yaml
- banner:
  - link "Rekey.":
    - /url: /
  - navigation "Sections":
    - link "How it works":
      - /url: "#story"
    - link "Before / after":
      - /url: "#shatter"
    - link "Proof":
      - /url: "#proof"
    - link "Verify":
      - /url: "#verify"
  - link "Check an address":
    - /url: /app
- main:
  - heading "Turn the key. Prove it." [level=1]
  - paragraph: An app won’t let me in with my old account. I want one tap that fixes it so I can get in.
  - link "Check an address →":
    - /url: /app
  - link "See the proof":
    - /url: "#proof"
  - paragraph: Live Diana testnet · block 10,939,985
  - paragraph: The proven key — 2,592 real bytes from rotation tx 322794CE… Hover a cell to inspect it.
  - paragraph: Recorded 2,592-byte ML-DSA-87 public key
  - region "Key numbers":
    - paragraph: 17 of 190
    - paragraph: recent signers held a legacy key Recorded
    - paragraph: 2,592
    - paragraph: bytes in one ML-DSA-87 public key Recorded
    - paragraph: 437,189
    - paragraph: gas for the rotation, fee 0.06 QOR Recorded
    - paragraph: —
    - paragraph: accounts upgraded Illustration
    - paragraph: The 17-of-190 sample was walked newest-first through REST on 2026-11-28. Including the team’s own test account it is 18 of 192. The registry counter is a chain read, never a typed number.
  - heading "From refused to proven, in one rotation." [level=2]
  - text: "1"
  - heading "Paste an address" [level=3]
  - paragraph: "The app reads pqcKeyStatus from evm-testnet. Four values come back: registered, algorithm, public key, possessionProven."
  - text: "2"
  - heading "See false" [level=3]
  - paragraph: "A legacy key shows possessionProven: false. PoP-gated apps refuse the account — re-registering the same key is refused too."
  - text: "3"
  - heading "Upgrade in QoreX or the CLI" [level=3]
  - paragraph: Rotation is dual-signed by the old and new keys and runs in QoreX’s own key screen or the local companion CLI. This page never sees a secret.
  - text: "4"
  - 'heading "Refresh: true" [level=3]'
  - paragraph: "The same address now reads possessionProven: true, the gate accepts it, and the registry counter goes up by one."
  - paragraph: Paste an address
  - paragraph: 0x2e46…97cb — or any 0x / qor1… address.
  - heading "One key shatters. The other holds." [level=2]
  - paragraph: Both panels draw real bytes from the same rotation transaction. The old key was registered without a proof of possession — gates refuse it. The new key proves possession, and the same gates accept it.
  - heading "Before — the old key" [level=3]
  - text: Recorded
  - paragraph: "possessionProven: false — gates refuse it."
  - heading "After — the proven key" [level=3]
  - text: Recorded
  - paragraph: "possessionProven: true — gates accept it."
  - paragraph:
    - text: Bytes from rotation tx
    - link "322794CE…52492D":
      - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
    - text: · testnet, 2026-11-29 · height 10940416.
  - heading "What the chain actually returns." [level=2]
  - paragraph:
    - text: One call,
    - code: pqcKeyStatus
    - text: ", on the precompile. Four values. The fourth one decides whether the account gets in."
  - 'img "Diagram: address goes into pqcKeyStatus, four values come out, possessionProven decides the gate"': pqcKeyStatus(0x2e46…97cb) 0x…0a02 · evm-testnet → (true, 1, 2,592 bytes, true) address in gate decides
  - paragraph: Terminal — real events Recorded
  - text: "$ rekey status qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu registered: true algorithmId: 1 (ML-DSA-87) pubkey length: 2592 bytes possessionProven: true $ rotation tx 322794CE…52492D height 10940416 · code 0 · gas 437189 · fee 0.06 QOR 2026-11-29T00:50:13Z"
  - link "Open the rotation tx in the explorer →":
    - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
  - heading "Every claim has a record." [level=2]
  - paragraph: Real hashes, real heights. Click any record to open it.
  - link "rotation tx 322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D":
    - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
  - link "proven key hash 0x5f91ee567b07492abc34b325506abb8c867d21ab43cb25bc96c96fac01aba8b7":
    - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
  - link "legacy key hash 0x461f317375370dd41bc7cd06f8a9aacdabde6fa551f2ee2b92c78d83a827adcb":
    - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
  - link "sample account 0x4fd1348f5156eb49bd5d4511765317677e3795cc":
    - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
  - link "rotation tx 322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D":
    - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
  - link "proven key hash 0x5f91ee567b07492abc34b325506abb8c867d21ab43cb25bc96c96fac01aba8b7":
    - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
  - link "legacy key hash 0x461f317375370dd41bc7cd06f8a9aacdabde6fa551f2ee2b92c78d83a827adcb":
    - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
  - link "sample account 0x4fd1348f5156eb49bd5d4511765317677e3795cc":
    - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
  - paragraph: Recorded Key hashes are keccak256 of the exact 2,592-byte keys in the rotation transaction.
  - heading "Verify it yourself." [level=2]
  - list:
    - listitem: Read pqcKeyStatus for the sample address — four values, possessionProven true.
    - listitem: Open the rotation tx in the explorer — code 0, height 10940416.
    - listitem: Hash the proven key — keccak256 matches 0x5f91ee56…ba8b7.
    - listitem: Run the companion CLI status command — same four values, no secret needed.
  - paragraph: CLI receipt Recorded
  - text: "$ rekey status 0x4fd1348f5156eb49bd5d4511765317677e3795cc registered: true · algorithmId: 1 pubkey: 2592 bytes · possessionProven: true $ rekey upgrade --old-key ./old-key.json new key written (0600) before broadcast tx 322794CE83E9F42CEFD0D1C5E813B0D841FB18B7 DA7B88996B2B68CFDA52492D · code 0"
  - paragraph: The CLI never prints a secret and never reads a mnemonic from argv.
  - heading "Check an address. See the proof." [level=2]
  - text: Paste an address
  - textbox "Paste an address":
    - /placeholder: 0x… or qor1…
    - text: "0x4fd1348f5156eb49bd5d4511765317677e3795cc"
  - button "Check the key"
  - paragraph:
    - text: No key or secret is ever asked for here — only a public address.
    - button "Try the sample account"
    - text: (the rotated one, tx 322794CE…).
  - heading "Key status" [level=3]
  - text: Live
  - term: registered
  - definition: "true"
  - term: algorithmId
  - definition: 1 (ML-DSA-87)
  - term: public key length
  - definition: 2592 bytes
  - term: possessionProven
  - definition: "true"
  - paragraph: Proven key. PoP-gated apps accept this account.
  - paragraph:
    - text: Read from
    - code: pqcKeyStatus
    - text: on evm-testnet · block 10,939,985 · qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu.
  - heading "Standing permissions the rotation would touch" [level=4]
  - list:
    - listitem:
      - text: "Authz grants:"
      - strong: "0"
    - listitem:
      - text: "EVM window:"
      - strong: none open
    - listitem:
      - text: "EIP-7702 consent:"
      - strong: none (nonce 17)
    - listitem:
      - text: "Algorithm:"
      - strong: dilithium5
      - text: · key type
      - strong: hybrid
  - heading "Gate demo" [level=4]
  - paragraph: "The PopGate contract is not deployed yet, so this demo is an Illustration of what the gate will do: it reads the same four values and refuses unless they are all proven."
  - paragraph: Gate would accept this account.
  - paragraph:
    - link "Open the full app →":
      - /url: /app
    - text: for grants, EVM window, 7702 consent and the upgrade panel.
  - heading "Check an address. See the proof." [level=2]
  - paragraph: Paste an address. See the four values the chain returns. Upgrade from QoreX or the companion CLI — never from this page.
  - link "Check an address":
    - /url: /app
- contentinfo:
  - paragraph: Rekey.
  - paragraph: Turn one key into a proven key. Testnet only — qorechain-diana, EVM chain id 9800. No mainnet claims.
  - navigation "Footer":
    - link "Landing":
      - /url: /
    - link "Check an address":
      - /url: /app
    - link "Rotation tx 322794CE…":
      - /url: https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D
  - paragraph: This page never asks for a key or a secret. Rotation runs in QoreX’s own key screen or the local companion CLI.
```

# Test source

```ts
  1   | import { expect, test, type Page } from '@playwright/test';
  2   | import { ethers } from 'ethers';
  3   | 
  4   | const SAMPLE_HEX = '0x4fd1348f5156eb49bd5d4511765317677e3795cc';
  5   | const SAMPLE_BECH = 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu';
  6   | 
  7   | const IFACE = new ethers.Interface([
  8   |   'function pqcKeyStatus(address) returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)',
  9   | ]);
  10  | 
  11  | function provenKeyHex(): string {
  12  |   // 2,592 zero bytes stand in for the key in the mocked chain response;
  13  |   // the length (the property under test) is exact.
  14  |   return '0x' + 'ab'.repeat(2592);
  15  | }
  16  | 
  17  | function mockChain(page: Page, proven: boolean) {
  18  |   const encoded = IFACE.encodeFunctionResult('pqcKeyStatus', [true, 1, provenKeyHex(), proven]);
  19  |   return page.route('https://evm-testnet.qore.host/**', async (route) => {
  20  |     const body = route.request().postDataJSON() as { method?: string };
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
> 60  |     await expect(page.getByText('Check an address. See the proof.')).toBeVisible();
      |                                                                      ^ Error: expect(locator).toBeVisible() failed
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
  121 |     await page.goto('/');
  122 |     await expect(page.getByRole('heading', { name: 'Turn the key. Prove it.' })).toBeVisible();
  123 |     await expect(page.getByTestId('bytefield')).toBeVisible();
  124 |     await expect(page.getByTestId('cli-receipt')).toBeVisible();
  125 |     expect(errors).toEqual([]);
  126 |   });
  127 | });
  128 | 
```