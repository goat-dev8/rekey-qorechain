import { describe, expect, it, vi } from 'vitest';
import {
  CONNECTION_STORAGE_KEY,
  DIANA_CHAIN_ID,
  QOREX_RDNS,
  QOREX_TESTNET_INSTRUCTIONS,
  clearStoredConnection,
  isDianaChain,
  isQorexSource,
  parseChainId,
  pickProvider,
  pollFor,
  pollForQorexNative,
  readConnectedAccounts,
  readNativeQorexAddress,
  readStoredConnection,
  saveConnection,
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
  it('4001 is a user closing the wallet, in plain words', () => {
    expect(translateWalletError({ code: 4001 })).toBe(
      'You closed the wallet without connecting. Nothing changed.',
    );
  });
  it('4100 points at QoreX in-app switching, not the site', () => {
    expect(translateWalletError({ code: 4100 })).toMatch(/QoreX/);
    expect(translateWalletError({ code: 4100 })).toMatch(/Diana/);
  });
  it('4902 names the unknown chain', () => {
    expect(translateWalletError({ code: 4902 })).toMatch(/9800/);
  });
  it('a connection failure carries the wallet reason', () => {
    expect(translateWalletError({ message: 'boom' })).toMatch(/Could not connect: boom/);
    expect(translateWalletError(undefined)).toMatch(/Could not connect/);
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

function memoryStore(initial: Record<string, string> = {}): Storage {
  const data = { ...initial };
  return {
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => {
      data[k] = v;
    },
    removeItem: (k: string) => {
      delete data[k];
    },
    clear: () => {
      for (const k of Object.keys(data)) delete data[k];
    },
    key: (i: number) => Object.keys(data)[i] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  } as Storage;
}

describe('remembered connection (auto-reconnect)', () => {
  it('round-trips a stored QoreX connection', () => {
    const store = memoryStore();
    saveConnection(store, { kind: 'qorex-evm', address: '0xabc' });
    expect(JSON.parse(store.getItem(CONNECTION_STORAGE_KEY)!)).toEqual({ kind: 'qorex-evm', address: '0xabc' });
    expect(readStoredConnection(store)).toEqual({ kind: 'qorex-evm', address: '0xabc' });
    clearStoredConnection(store);
    expect(readStoredConnection(store)).toBeNull();
  });
  it('rejects unknown kinds and malformed JSON', () => {
    expect(readStoredConnection(memoryStore({ [CONNECTION_STORAGE_KEY]: '{"kind":"browser"}' }))).toBeNull();
    expect(readStoredConnection(memoryStore({ [CONNECTION_STORAGE_KEY]: 'not json' }))).toBeNull();
    expect(readStoredConnection(memoryStore())).toBeNull();
  });
  it('identifies the native lane as a QoreX source', () => {
    expect(isQorexSource('qorex-native')).toBe(true);
  });
});

describe('poll-retry (late extension injection)', () => {
  it('returns the value as soon as it appears', async () => {
    let calls = 0;
    const value = await pollFor(
      () => {
        calls += 1;
        return calls >= 3 ? 'ready' : undefined;
      },
      (v) => v !== undefined,
      1500,
      10,
      async () => {},
    );
    expect(value).toBe('ready');
    expect(calls).toBe(3);
  });
  it('gives up after the timeout and returns the last read', async () => {
    const value = await pollFor(() => undefined, (v) => v !== undefined, 25, 10, async () => {});
    expect(value).toBeUndefined();
  });
  it('pollForQorexNative finds a late native provider', async () => {
    let calls = 0;
    const fake = { isQoreX: true } as never;
    const found = await pollForQorexNative(
      1500,
      () => {
        calls += 1;
        return calls >= 2 ? fake : undefined;
      },
    );
    expect(found).toBe(fake);
  });
});

describe('native lane (getQorexNative)', () => {
  it('enables Diana and converts the qor1 address to hex', async () => {
    const calls: string[] = [];
    const native = {
      enable: vi.fn(async (chainId: string) => {
        calls.push(`enable:${chainId}`);
      }),
      getKey: vi.fn(async () => ({ bech32Address: 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu', algo: 'secp256k1' })),
    };
    const result = await readNativeQorexAddress(native as never);
    expect(calls).toEqual(['enable:qorechain-diana']);
    expect(result.bech32Address).toBe('qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu');
    expect(result.hexAddress).toBe('0x4fd1348f5156eb49bd5d4511765317677e3795cc');
    expect(result.algo).toBe('secp256k1');
  });
  it('rejects an unreadable native address', async () => {
    const native = {
      enable: vi.fn(async () => {}),
      getKey: vi.fn(async () => ({ bech32Address: 'garbage', algo: 'secp256k1' })),
    };
    await expect(readNativeQorexAddress(native as never)).rejects.toThrow(/cannot read/);
  });
  it('accepts a coin-60 (Ethereum) account at connect — it can sign ML-DSA-87 too', async () => {
    // Verified live 29 Nov 2026: with the coin-60 account active,
    // getKey returns algo 'ethsecp256k1' — and that account's
    // signArbitrary pq.signature (4,627 bytes) passes on-chain
    // pqcVerify once its key is registered. No account is refused at
    // connect time for being coin-60; the signature is what counts,
    // and the contract is the authority on it.
    const native = {
      enable: vi.fn(async () => {}),
      getKey: vi.fn(async () => ({ bech32Address: 'qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz', algo: 'ethsecp256k1' })),
    };
    const result = await readNativeQorexAddress(native as never);
    expect(result.hexAddress).toBe('0xb9c49f02fbcfad4390a255f5647410e2e38d0d48');
    expect(result.algo).toBe('ethsecp256k1');
  });
  it('accepts a key that reports no algo (older builds / test fakes)', async () => {
    const native = {
      enable: vi.fn(async () => {}),
      getKey: vi.fn(async () => ({ bech32Address: 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu' })),
    };
    const result = await readNativeQorexAddress(native as never);
    expect(result.hexAddress).toBe('0x4fd1348f5156eb49bd5d4511765317677e3795cc');
  });
});

describe('silent reconnect (eth_accounts)', () => {
  it('reads already-connected accounts without prompting', async () => {
    const provider = fakeProvider();
    provider.request = vi.fn(async (args: { method: string }) => {
      if (args.method === 'eth_accounts') return ['0xabc'];
      return undefined;
    });
    await expect(readConnectedAccounts(provider)).resolves.toEqual(['0xabc']);
    expect(provider.request).toHaveBeenCalledWith({ method: 'eth_accounts' });
  });
  it('returns [] when the site is not connected', async () => {
    const provider = fakeProvider();
    provider.request = vi.fn(async () => []);
    await expect(readConnectedAccounts(provider)).resolves.toEqual([]);
  });
});
