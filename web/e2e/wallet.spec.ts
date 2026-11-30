import { expect, test, type Page } from '@playwright/test';
import { ethers } from 'ethers';
import { mldsa87 } from '@qorechain/pqc';
import { POPGATE_ADDRESS, REGISTRY_ADDRESS } from '../src/config';
import { buildRecordText, prefixedRecordBytes, pubkeyHashOf } from '../src/lib/record';

const SAMPLE_HEX = '0x4fd1348f5156eb49bd5d4511765317677e3795cc';
const SAMPLE_BECH = 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu';
const OTHER_BECH = 'qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz';
const RECORD_TX_HASH = `0x${'cd'.repeat(32)}`;

/**
 * A real ML-DSA-87 keypair generated in memory for this run only (never
 * committed, never a real key). The mocked chain returns its public key
 * as the proven key, and the fake QoreX signs the record text with it
 * for real — so the page's client-side verify gate (added after these
 * tests were written) sees a signature that genuinely verifies, and the
 * record flow reaches the relayer mock. The old all-0xab stub signature
 * could never verify against any key, so the two sign-and-record tests
 * failed on main even before this dashboard rebuild.
 */
const RECORD_KEYS = mldsa87.keygen();
const RECORD_TEXT = buildRecordText(SAMPLE_HEX, pubkeyHashOf(RECORD_KEYS.publicKey));
const RECORD_SIG_B64 = Buffer.from(
  mldsa87.sign(RECORD_KEYS.secretKey, prefixedRecordBytes(RECORD_TEXT)),
).toString('base64');

/**
 * A second keypair for the stale-signer case (R2): the fake QoreX
 * signs the record text with this PRE-rotation key while the mocked
 * chain reports RECORD_KEYS as the proven key — a real 4,627-byte
 * signature that genuinely verifies against the old key and fails
 * against the current one, so the page's client-side gate refuses it
 * exactly as it did live.
 */
const STALE_KEYS = mldsa87.keygen();
const STALE_SIG_B64 = Buffer.from(
  mldsa87.sign(STALE_KEYS.secretKey, prefixedRecordBytes(RECORD_TEXT)),
).toString('base64');

const IFACE = new ethers.Interface([
  'function pqcKeyStatus(address) returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)',
]);
const GATE_IFACE = new ethers.Interface(['function isProven(address) returns (bool)']);
const REGISTRY_IFACE = new ethers.Interface(['function upgradeCount() returns (uint256)']);

function provenKeyHex(): string {
  return `0x${Buffer.from(RECORD_KEYS.publicKey).toString('hex')}`;
}

async function mockChain(page: Page, proven: boolean) {
  const statusEncoded = IFACE.encodeFunctionResult('pqcKeyStatus', [true, 1, provenKeyHex(), proven]);
  const gateEncoded = GATE_IFACE.encodeFunctionResult('isProven', [proven]);
  const countEncoded = REGISTRY_IFACE.encodeFunctionResult('upgradeCount', [1]);
  await page.route('https://evm-testnet.qore.host/**', async (route) => {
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
  await page.route('**/rest/**', async (route) => {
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

/** Paste an address and read it — the visitor flow, no wallet at all. */
async function checkAddress(page: Page, address: string) {
  await page.getByTestId('app-tab-check-key').click();
  await page.getByTestId('address-input').fill(address);
  await page.getByTestId('check-button').click();
  await expect(page.getByTestId('status-result')).toBeVisible();
}

/**
 * Fake QoreX native provider. `sign` controls signArbitrary: 'ok' returns
 * the hybrid object current builds return live (pq.signature = 4,627
 * bytes base64; top-level signature = 64-byte classical), 'stale'
 * returns a real signature by a DIFFERENT key than the proven one (the
 * R2 stale signer: QoreX signing with the pre-rotation key), 'secp64'
 * returns a raw 64-byte answer (no registered ML-DSA-87 key), 'refused'
 * throws the documented refusal, 'absent' leaves the method throwing
 * like a build without it.
 */
async function injectFakeQorexNative(
  page: Page,
  opts: { bech32?: string; algo?: string; sign?: 'ok' | 'refused' | 'absent' | 'secp64' | 'stale'; enableThrows?: number },
) {
  const bech32 = opts.bech32 ?? SAMPLE_BECH;
  const algo = opts.algo ?? 'secp256k1';
  await page.addInitScript(({ bech32, algo, sign, enableThrows, sigB64, staleSigB64 }) => {
    (window as unknown as { qorex?: unknown }).qorex = {
      native: {
        isQoreX: true,
        capabilities: ['listAccounts', 'signAndBroadcast'],
        enable: async () => {
          if (enableThrows) {
            const err = new Error('User rejected the request') as Error & { code: number };
            err.code = enableThrows;
            throw err;
          }
          return null;
        },
        getKey: async () => ({ bech32Address: bech32, algo }),
        signDirect: async () => {
          throw new Error('not used here');
        },
        signArbitrary: async (_chainId: string, _signer: string, _data: string) => {
          if (sign === 'refused') throw new Error('QoreX: signArbitrary not yet supported');
          if (sign === 'secp64') return Array.from({ length: 64 }, () => 0xcd);
          if (sign === 'stale') {
            const toB64 = (n: number, fill: number) =>
              btoa(Array.from({ length: n }, () => String.fromCharCode(fill)).join(''));
            return {
              signatureType: 'ml-dsa-87-hybrid',
              classical: { keyType: 'secp256k1', publicKey: 'A+5OY0zE7YPYjAF7utO6ZbvPgqL8Dri+yb9ssI2qxdgB', signature: toB64(64, 0xcd) },
              pq: { algorithmId: 1, signature: staleSigB64 },
              pub_key: { type: 'tendermint/PubKeySecp256k1', value: 'abc' },
              signature: toB64(64, 0xcd),
            };
          }
          if (sign === 'ok') {
            const toB64 = (n: number, fill: number) =>
              btoa(Array.from({ length: n }, () => String.fromCharCode(fill)).join(''));
            return {
              signatureType: 'ml-dsa-87-hybrid',
              classical: { keyType: 'secp256k1', publicKey: 'A+5OY0zE7YPYjAF7utO6ZbvPgqL8Dri+yb9ssI2qxdgB', signature: toB64(64, 0xcd) },
              pq: { algorithmId: 1, signature: sigB64 },
              pub_key: { type: 'tendermint/PubKeySecp256k1', value: 'abc' },
              signature: toB64(64, 0xcd),
            };
          }
          throw new Error('QoreX: signArbitrary not yet supported');
        },
      },
    };
  }, { bech32, algo, sign: opts.sign ?? 'absent', enableThrows: opts.enableThrows, sigB64: RECORD_SIG_B64, staleSigB64: STALE_SIG_B64 });
}

test('visitor: paste-only check shows no connect button before or after the check', async ({ page }) => {
  await mockChain(page, false);
  await page.goto('/app');

  // No wallet is installed and none is offered as an entry step.
  await expect(page.getByTestId('connect-wallet-button')).toHaveCount(0);
  await expect(page.getByTestId('connect-qorex-native-button')).toHaveCount(0);
  await expect(page.getByTestId('start-here')).toContainText('no wallet needed');

  // A legacy address: status reads, verdict is legacy, and there is still
  // no connect button anywhere — rotation is the CLI's job, not the page's.
  await checkAddress(page, OTHER_BECH);
  await expect(page.getByTestId('status-proven')).toHaveText('false');
  await expect(page.getByTestId('status-verdict')).toContainText('Legacy key');
  await expect(page.getByTestId('connect-wallet-button')).toHaveCount(0);
  await expect(page.getByTestId('connect-qorex-native-button')).toHaveCount(0);
  await expect(page.getByTestId('record-panel')).toHaveCount(0);
});

test('record: a proven address shows Record it, with QoreX connect only there', async ({ page }) => {
  await mockChain(page, true);
  await injectFakeQorexNative(page, { sign: 'ok' });
  await page.goto('/app');

  await expect(page.getByTestId('connect-wallet-button')).toHaveCount(0);
  await checkAddress(page, SAMPLE_BECH);
  await expect(page.getByTestId('status-proven')).toHaveText('true');

  // The connect button appears only now, inside the Record step — and
  // only the native lane: recording signs, it never pays or broadcasts.
  const panel = page.getByTestId('record-panel');
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId('record-signing-note')).toContainText('Verified live');
  await expect(panel.getByTestId('record-text')).toContainText('rekey:record|0x4fd1');
  await expect(panel.getByTestId('connect-wallet-button')).toHaveCount(0);
  await expect(panel.getByTestId('connect-qorex-native-button')).toBeVisible();
  await expect(panel.getByTestId('record-button')).toBeDisabled();
});

test('record: QoreX signs and the relayer returns a tx hash', async ({ page }) => {
  await mockChain(page, true);
  await injectFakeQorexNative(page, { sign: 'ok' });
  await page.route('**/record-relay/record', async (route) => {
    const body = route.request().postDataJSON() as { data?: string; signature?: string };
    expect(body.data).toMatch(/^rekey:record\|0x4fd1/);
    // A real 4,627-byte ML-DSA-87 signature: 9,254 hex chars, not the
    // old all-0xab stub.
    expect(body.signature).toMatch(/^0x[0-9a-f]{9254}$/);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ txHash: RECORD_TX_HASH }) });
  });
  await page.goto('/app');
  await checkAddress(page, SAMPLE_BECH);

  const panel = page.getByTestId('record-panel');
  await panel.getByTestId('connect-qorex-native-button').click();
  await expect(panel.getByTestId('wallet-connected')).toBeVisible();
  await expect(panel.getByTestId('wallet-bech32-address')).toHaveText(SAMPLE_BECH);

  await panel.getByTestId('record-button').click();
  await expect(panel.getByTestId('record-success')).toContainText('Recorded on chain');
  await expect(panel.getByTestId('record-success')).toContainText(RECORD_TX_HASH.slice(0, 10));
});

test('record: a signArbitrary refusal is an update-QoreX message, the page keeps working', async ({ page }) => {
  await mockChain(page, true);
  await injectFakeQorexNative(page, { sign: 'refused' });
  await page.goto('/app');
  await checkAddress(page, SAMPLE_BECH);

  const panel = page.getByTestId('record-panel');
  await panel.getByTestId('connect-qorex-native-button').click();
  await expect(panel.getByTestId('wallet-connected')).toBeVisible();

  await panel.getByTestId('record-button').click();
  await expect(panel.getByTestId('record-error')).toContainText('Update QoreX');
  await expect(panel.getByTestId('record-error')).toContainText('probe A');
  // The refusal changes nothing else: the live status is still there.
  await expect(page.getByTestId('status-proven')).toHaveText('true');
  await expect(page.getByTestId('status-verdict')).toContainText('Proven key');
});

test('record: a coin-60 (Ethereum) QoreX account records through its hybrid signature', async ({ page }) => {
  await mockChain(page, true);
  // Verified live 29 Nov 2026: a coin-60 account's pq.signature
  // (4,627 bytes) passes on-chain pqcVerify once its key is
  // registered — it is not refused at connect, and the record uses
  // the post-quantum part, never the 64-byte classical field.
  await injectFakeQorexNative(page, { algo: 'ethsecp256k1', sign: 'ok' });
  await page.route('**/record-relay/record', async (route) => {
    const body = route.request().postDataJSON() as { data?: string; signature?: string };
    expect(body.data).toMatch(/^rekey:record\|0x4fd1/);
    expect(body.signature).toMatch(/^0x[0-9a-f]{9254}$/);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ txHash: RECORD_TX_HASH }) });
  });
  await page.goto('/app');
  await checkAddress(page, SAMPLE_BECH);

  const panel = page.getByTestId('record-panel');
  await panel.getByTestId('connect-qorex-native-button').click();
  await expect(panel.getByTestId('wallet-connected')).toBeVisible();

  await panel.getByTestId('record-button').click();
  await expect(panel.getByTestId('record-success')).toContainText('Recorded on chain');
});

test('record: a secp-only (64-byte) answer is refused with no-registered-key guidance', async ({ page }) => {
  await mockChain(page, true);
  await injectFakeQorexNative(page, { sign: 'secp64' });
  await page.goto('/app');
  await checkAddress(page, SAMPLE_BECH);

  const panel = page.getByTestId('record-panel');
  await panel.getByTestId('connect-qorex-native-button').click();
  await expect(panel.getByTestId('wallet-connected')).toBeVisible();

  await panel.getByTestId('record-button').click();
  await expect(panel.getByTestId('record-error')).toContainText('no post-quantum signature');
  await expect(panel.getByTestId('record-error')).toContainText('4,627 bytes');
  // The refusal changes nothing else: the live status is still there.
  await expect(page.getByTestId('status-proven')).toHaveText('true');
});

test('record: a stale-signer signature offers the unsigned path, which records', async ({ page }) => {
  await mockChain(page, true);
  await injectFakeQorexNative(page, { sign: 'stale' });
  // The signed POST must never happen: the client-side gate refuses
  // the stale signature before any relayer call. The unsigned POST
  // carries only the account — no signature, no record text.
  await page.route('**/record-relay/record', async (_route) => {
    throw new Error('signed record must not be attempted for a stale signer');
  });
  await page.route('**/record-relay/record-unsigned', async (route) => {
    const body = route.request().postDataJSON() as { account?: string; signature?: string };
    expect(body.account).toBe(SAMPLE_HEX);
    expect(body.signature).toBeUndefined();
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ txHash: RECORD_TX_HASH }) });
  });
  await page.goto('/app');
  await checkAddress(page, SAMPLE_BECH);

  const panel = page.getByTestId('record-panel');
  // Pre-problem guidance: record before you rotate, shown while
  // nothing has been recorded yet.
  await expect(panel.getByTestId('record-rotate-tip')).toContainText('record before you rotate');
  await expect(panel.getByTestId('record-unsigned-button')).toHaveCount(0);
  await panel.getByTestId('connect-qorex-native-button').click();
  await expect(panel.getByTestId('wallet-connected')).toBeVisible();

  await panel.getByTestId('record-button').click();
  await expect(panel.getByTestId('record-error')).toContainText('before your rotation');
  // The escape hatch appears only in this error context.
  await expect(panel.getByTestId('record-unsigned-button')).toBeVisible();
  await panel.getByTestId('record-unsigned-button').click();
  await expect(panel.getByTestId('record-success')).toContainText('Recorded on chain');
  await expect(panel.getByTestId('record-success')).toContainText(RECORD_TX_HASH.slice(0, 10));
});

test('visitor: an EIP-55 checksummed address is accepted and normalised', async ({ page }) => {
  await mockChain(page, true);
  await page.goto('/app');

  // The exact string a wallet or explorer copies: mixed-case checksum.
  await checkAddress(page, '0x4Fd1348f5156Eb49bD5d4511765317677E3795cc');
  await expect(page.getByTestId('status-proven')).toHaveText('true');
  await expect(page.getByTestId('status-verdict')).toContainText('Proven key');
});

test('record: a connected wallet for a different address cannot record', async ({ page }) => {
  await mockChain(page, true);
  await injectFakeQorexNative(page, { bech32: OTHER_BECH, sign: 'ok' });
  await page.goto('/app');
  await checkAddress(page, SAMPLE_BECH);

  const panel = page.getByTestId('record-panel');
  await panel.getByTestId('connect-qorex-native-button').click();
  await expect(panel.getByTestId('wallet-connected')).toBeVisible();
  await panel.getByTestId('record-button').click();
  await expect(panel.getByTestId('record-error')).toContainText('different address');
});

test('record: a generic EVM wallet offers no connect button in the Record step', async ({ page }) => {
  await mockChain(page, true);
  await page.addInitScript(({ sampleHex }) => {
    const provider = {
      request: async ({ method }: { method: string }) => {
        if (method === 'eth_requestAccounts') return [sampleHex];
        if (method === 'eth_accounts') return [sampleHex];
        if (method === 'eth_chainId') return '0x2648';
        throw new Error(`unsupported method ${method}`);
      },
    };
    window.addEventListener('eip6963:requestProvider', () => {
      window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
        detail: { info: { uuid: 'fake-generic', name: 'Generic', icon: '', rdns: 'io.generic' }, provider },
      }));
    });
  }, { sampleHex: SAMPLE_HEX });
  await page.goto('/app');
  await checkAddress(page, SAMPLE_BECH);

  const panel = page.getByTestId('record-panel');
  await expect(panel.getByTestId('connect-wallet-button')).toHaveCount(0);
  await expect(panel.getByTestId('connect-qorex-native-button')).toBeVisible();
});

test('record: a remembered QoreX native connection comes back without a click', async ({ page }) => {
  await mockChain(page, true);
  await injectFakeQorexNative(page, { sign: 'ok' });
  await page.addInitScript(({ sampleHex }) => {
    window.localStorage.setItem('rekey-wallet-connection', JSON.stringify({ kind: 'qorex-native', address: sampleHex }));
  }, { sampleHex: SAMPLE_HEX });
  await page.goto('/app');
  await checkAddress(page, SAMPLE_BECH);

  const panel = page.getByTestId('record-panel');
  await expect(panel.getByTestId('wallet-connected')).toBeVisible();
  await expect(panel.getByTestId('wallet-bech32-address')).toHaveText(SAMPLE_BECH);
});

test('record: closing the wallet says so in plain words, nothing changed', async ({ page }) => {
  await mockChain(page, true);
  await injectFakeQorexNative(page, { enableThrows: 4001 });
  await page.goto('/app');
  await checkAddress(page, SAMPLE_BECH);

  const panel = page.getByTestId('record-panel');
  await panel.getByTestId('connect-qorex-native-button').click();
  await expect(panel.getByTestId('wallet-error')).toHaveText('You closed the wallet without connecting. Nothing changed.');
  await expect(panel.getByTestId('wallet-connected')).toHaveCount(0);
});
