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
  return '0x' + 'ab'.repeat(2592);
}

async function mockChain(page: Page) {
  const statusEncoded = IFACE.encodeFunctionResult('pqcKeyStatus', [true, 1, provenKeyHex(), true]);
  const gateEncoded = GATE_IFACE.encodeFunctionResult('isProven', [true]);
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

/**
 * Fake EIP-6963 wallet. `chainId` is the chain the wallet reports;
 * `switchable` wallets honour wallet_switchEthereumChain by moving to Diana.
 */
async function injectFakeWallet(page: Page, opts: { rdns: string; name: string; chainId: string; switchable: boolean }) {
  await page.addInitScript(({ rdns, name, chainId, switchable, sampleHex }) => {
    let currentChain = chainId;
    const provider = {
      request: async ({ method }: { method: string }) => {
        if (method === 'eth_requestAccounts') return [sampleHex];
        if (method === 'eth_accounts') return [sampleHex];
        if (method === 'eth_chainId') return currentChain;
        if (method === 'wallet_switchEthereumChain') {
          if (!switchable) {
            const err = new Error('QoreX refused the request from this site') as Error & { code: number };
            err.code = 4100;
            throw err;
          }
          currentChain = '0x2648';
          return null;
        }
        throw new Error(`unsupported method ${method}`);
      },
    };
    window.addEventListener('eip6963:requestProvider', () => {
      window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
        detail: { info: { uuid: `fake-${rdns}`, name, icon: '', rdns }, provider },
      }));
    });
  }, { ...opts, sampleHex: SAMPLE_HEX });
}

test('wallet: QoreX on Diana connects and checks its own address live', async ({ page }) => {
  await mockChain(page);
  await injectFakeWallet(page, { rdns: 'network.qore.qorex', name: 'QoreX', chainId: '0x2648', switchable: false });
  await page.goto('/app');

  await expect(page.getByTestId('connect-wallet-button')).toBeVisible();
  await page.getByTestId('connect-wallet-button').click();

  await expect(page.getByTestId('wallet-connected')).toBeVisible();
  await expect(page.getByTestId('wallet-name')).toHaveText('QoreX');
  await expect(page.getByTestId('wallet-address')).toContainText('0x4fd1');
  await expect(page.getByTestId('wallet-chain')).toContainText('Diana testnet (9800)');
  // The connected address is checked automatically: live pqcKeyStatus read.
  await expect(page.getByTestId('status-registered')).toHaveText('true');
  await expect(page.getByTestId('status-algorithm')).toContainText('1');
  await expect(page.getByTestId('status-pubkey-len')).toHaveText('2592 bytes');
  await expect(page.getByTestId('status-proven')).toHaveText('true');
  await expect(page.getByTestId('status-verdict')).toContainText('Proven key');
});

test('wallet: QoreX on mainnet shows in-app testnet instructions, no switch button', async ({ page }) => {
  await mockChain(page);
  await injectFakeWallet(page, { rdns: 'network.qore.qorex', name: 'QoreX', chainId: '0x1', switchable: false });
  await page.goto('/app');
  await page.getByTestId('connect-wallet-button').click();

  await expect(page.getByTestId('wallet-connected')).toBeVisible();
  await expect(page.getByTestId('wallet-chain')).toContainText('not Diana (9800)');
  await expect(page.getByTestId('qorex-testnet-help')).toContainText('Developer mode');
  await expect(page.getByTestId('switch-to-diana-button')).toHaveCount(0);
});

test('wallet: generic wallet on the wrong chain can switch to Diana', async ({ page }) => {
  await mockChain(page);
  await injectFakeWallet(page, { rdns: 'io.generic', name: 'Generic', chainId: '0x1', switchable: true });
  await page.goto('/app');
  await page.getByTestId('connect-wallet-button').click();

  await expect(page.getByTestId('wallet-chain')).toContainText('not Diana (9800)');
  await page.getByTestId('switch-to-diana-button').click();
  await expect(page.getByTestId('wallet-chain')).toContainText('Diana testnet (9800)');
});

test('wallet: a remembered QoreX connection comes back without a click', async ({ page }) => {
  await mockChain(page);
  await injectFakeWallet(page, { rdns: 'network.qore.qorex', name: 'QoreX', chainId: '0x2648', switchable: false });
  await page.addInitScript(() => {
    window.localStorage.setItem('rekey-wallet-connection', JSON.stringify({ kind: 'qorex-evm', address: '0x4fd1348f5156eb49bd5d4511765317677e3795cc' }));
  });
  await page.goto('/app');

  // Judge fast path: the one-minute guide is visible on first paint.
  await expect(page.getByTestId('start-here')).toContainText('One minute');
  // No click: the stored connection reconnects silently via eth_accounts.
  await expect(page.getByTestId('wallet-connected')).toBeVisible();
  await expect(page.getByTestId('wallet-address')).toContainText('0x4fd1');
  await expect(page.getByTestId('status-registered')).toHaveText('true');
});

test('wallet: closing the wallet says so in plain words, nothing changed', async ({ page }) => {
  await mockChain(page);
  await page.addInitScript(() => {
    const provider = {
      request: async ({ method }: { method: string }) => {
        if (method === 'eth_requestAccounts') {
          const err = new Error('User rejected the request') as Error & { code: number };
          err.code = 4001;
          throw err;
        }
        if (method === 'eth_chainId') return '0x2648';
        throw new Error(`unsupported method ${method}`);
      },
    };
    window.addEventListener('eip6963:requestProvider', () => {
      window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
        detail: { info: { uuid: 'fake-reject', name: 'QoreX', icon: '', rdns: 'network.qore.qorex' }, provider },
      }));
    });
  });
  await page.goto('/app');
  await page.getByTestId('connect-wallet-button').click();

  await expect(page.getByTestId('wallet-error')).toHaveText('You closed the wallet without connecting. Nothing changed.');
  await expect(page.getByTestId('wallet-connected')).toHaveCount(0);
});

test('wallet: native lane connects the qor1 address via getQorexNative', async ({ page }) => {
  await mockChain(page);
  await page.addInitScript(({ sampleBech }) => {
    (window as unknown as { qorex?: unknown }).qorex = {
      native: {
        isQoreX: true,
        capabilities: ['listAccounts'],
        enable: async () => null,
        getKey: async () => ({ bech32Address: sampleBech }),
        signDirect: async () => {
          throw new Error('not used here');
        },
      },
    };
  }, { sampleBech: SAMPLE_BECH });
  await page.goto('/app');
  await page.getByTestId('connect-qorex-native-button').click();

  await expect(page.getByTestId('wallet-connected')).toBeVisible();
  await expect(page.getByTestId('wallet-name')).toHaveText('QoreX');
  await expect(page.getByTestId('wallet-bech32-address')).toHaveText(SAMPLE_BECH);
  await expect(page.getByTestId('wallet-chain')).toContainText('qorechain-diana');
  // The qor1 address maps to the same 0x address the status check reads.
  await expect(page.getByTestId('status-registered')).toHaveText('true');
  await expect(page.getByTestId('status-verdict')).toContainText('Proven key');
});
