import { describe, expect, it, vi } from 'vitest';
import {
  DIANA_CHAIN_ID,
  QOREX_RDNS,
  QOREX_TESTNET_INSTRUCTIONS,
  isDianaChain,
  isQorexSource,
  parseChainId,
  pickProvider,
  switchToDiana,
  translateWalletError,
  type Eip1193Provider,
  type ProviderAnnouncement,
} from '../wallet';

function fakeProvider(): Eip1193Provider & { calls: unknown[] } {
  const calls: unknown[] = [];
  return {
    calls,
    request: vi.fn(async (args: { method: string; params?: unknown[] }) => {
      calls.push(args);
      return undefined;
    }),
  };
}

function announce(name: string, rdns: string, provider: Eip1193Provider): ProviderAnnouncement {
  return { info: { uuid: `uuid-${rdns}`, name, rdns }, provider };
}

describe('provider selection', () => {
  it('prefers QoreX via EIP-6963 over a generic wallet announced first', () => {
    const generic = fakeProvider();
    const qorex = fakeProvider();
    const picked = pickProvider(
      [announce('Generic', 'io.generic', generic), announce('QoreX', QOREX_RDNS, qorex)],
      {},
    );
    expect(picked?.source).toBe('qorex-eip6963');
    expect(picked?.provider).toBe(qorex);
    expect(picked?.name).toBe('QoreX');
  });

  it('falls back to window.qorex.evm when no EIP-6963 announcement arrived', () => {
    const qorex = fakeProvider();
    const picked = pickProvider([], { qorexEvm: qorex });
    expect(picked?.source).toBe('qorex-window');
    expect(picked?.name).toBe('QoreX');
  });

  it('falls back to a generic window.ethereum provider last', () => {
    const eth = fakeProvider();
    const picked = pickProvider([], { ethereum: eth });
    expect(picked?.source).toBe('ethereum');
    expect(picked?.provider).toBe(eth);
  });

  it('returns null when no wallet is present at all', () => {
    expect(pickProvider([], {})).toBeNull();
  });

  it('identifies QoreX sources for the no-switch rule', () => {
    expect(isQorexSource('qorex-eip6963')).toBe(true);
    expect(isQorexSource('qorex-window')).toBe(true);
    expect(isQorexSource('ethereum')).toBe(false);
  });
});

describe('chain id', () => {
  it('parses hex, decimal and numeric chain ids', () => {
    expect(parseChainId('0x2648')).toBe(9800);
    expect(parseChainId('9800')).toBe(9800);
    expect(parseChainId(9800)).toBe(9800);
    expect(parseChainId('0x1')).toBe(1);
  });
  it('returns null for empty / invalid values', () => {
    expect(parseChainId(null)).toBeNull();
    expect(parseChainId(undefined)).toBeNull();
    expect(parseChainId('')).toBeNull();
    expect(parseChainId('nope')).toBeNull();
  });
  it('only 9800 is Diana', () => {
    expect(isDianaChain(DIANA_CHAIN_ID)).toBe(true);
    expect(isDianaChain(1)).toBe(false);
    expect(isDianaChain(null)).toBe(false);
  });
});

describe('wallet_switchEthereumChain', () => {
  it('asks for Diana as 0x2648 (generic wallets only)', async () => {
    const provider = fakeProvider();
    await switchToDiana(provider);
    expect(provider.calls).toEqual([
      { method: 'wallet_switchEthereumChain', params: [{ chainId: '0x2648' }] },
    ]);
  });
});

describe('error translation', () => {
  it('4001 is a user rejection, not a site failure', () => {
    expect(translateWalletError({ code: 4001 })).toMatch(/rejected/i);
  });
  it('4100 points at QoreX in-app switching, not the site', () => {
    expect(translateWalletError({ code: 4100 })).toMatch(/QoreX/);
    expect(translateWalletError({ code: 4100 })).toMatch(/Diana/);
  });
  it('4902 names the unknown chain', () => {
    expect(translateWalletError({ code: 4902 })).toMatch(/9800/);
  });
  it('unknown errors fall back to the wallet message', () => {
    expect(translateWalletError({ message: 'boom' })).toMatch(/boom/);
    expect(translateWalletError(undefined)).toMatch(/unknown error/i);
  });
});

describe('QoreX testnet instructions', () => {
  it('tells the user to switch inside QoreX via Developer mode', () => {
    expect(QOREX_TESTNET_INSTRUCTIONS).toMatch(/Developer mode/);
    expect(QOREX_TESTNET_INSTRUCTIONS).toMatch(/7 times/);
    expect(QOREX_TESTNET_INSTRUCTIONS).toMatch(/diana/i);
    expect(QOREX_TESTNET_INSTRUCTIONS).toMatch(/cannot switch/i);
  });
});
