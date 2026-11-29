// Wallet discovery + connection logic for Rekey (testnet only: Diana, EVM 9800).
//
// Facts (docs.qorechain.io/qorex/dapp-integration):
// - QoreX NEVER sets `window.ethereum`. Discovery is EIP-6963 with
//   rdns === 'network.qore.qorex'; the fallback is `window.qorex?.evm`,
//   then generic `window.ethereum`.
// - The native lane is `window.qorex.native` (Keplr pattern), reached through
//   the official `@qorechain/qorex-types` helper `getQorexNative()`:
//   `enable('qorechain-diana')` then `getKey('qorechain-diana')` yields the
//   qor1 address. The native lane is read-only here too — it only returns
//   the address; key management stays inside QoreX.
// - This site CANNOT switch QoreX to Diana: the wallet refuses the switch
//   (error 4100). The user switches inside QoreX: Developer mode (tap the
//   version number 7 times) -> "Switch to testnet (diana)".
// - `wallet_switchEthereumChain` to 0x2648 (9800) is offered ONLY for
//   generic wallets, never for QoreX.
// - Key management (register / migrate / rotate) is refused from any
//   website; rotation happens on QoreX's own key screen or via the CLI.
//   This site only READS `pqcKeyStatus` for the connected address.
//
// Everything in this file that can be pure, is pure — so vitest can cover
// provider selection, chain-id parsing and error translation with no DOM.

import { getQorexNative, QORECHAIN_TESTNET_CHAIN_ID, type QorexNativeProvider } from '@qorechain/qorex-types';
import { toHexAddress } from './address';

export { getQorexNative, QORECHAIN_TESTNET_CHAIN_ID };
export type { QorexNativeProvider };

export const QOREX_RDNS = 'network.qore.qorex';
export const DIANA_CHAIN_ID = 9800;
export const DIANA_CHAIN_ID_HEX = '0x2648';

export const QOREX_TESTNET_INSTRUCTIONS =
  'QoreX is on mainnet. Switch it to Diana testnet inside QoreX: ' +
  'open Settings, tap the version number 7 times to enable Developer mode, ' +
  'then choose "Switch to testnet (diana)". This site cannot switch QoreX ' +
  'for you — QoreX refuses network switches from a website.';

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void;
}

export interface ProviderAnnouncement {
  info: { uuid: string; name: string; icon?: string; rdns: string };
  provider: Eip1193Provider;
}

export type ProviderSource = 'qorex-eip6963' | 'qorex-window' | 'qorex-native' | 'ethereum';

/** Connection kinds remembered across visits (localStorage, no secrets). */
export type StoredConnectionKind = 'qorex-evm' | 'qorex-native';
export const CONNECTION_STORAGE_KEY = 'rekey-wallet-connection';

export interface StoredConnection {
  kind: StoredConnectionKind;
  /** Last connected address (public; shown while locked / reconnecting). */
  address?: string;
}

export function saveConnection(store: Pick<Storage, 'setItem'>, connection: StoredConnection): void {
  try {
    store.setItem(CONNECTION_STORAGE_KEY, JSON.stringify(connection));
  } catch {
    // Private mode / full storage: remembering is a convenience, not a need.
  }
}

export function readStoredConnection(store: Pick<Storage, 'getItem'>): StoredConnection | null {
  try {
    const raw = store.getItem(CONNECTION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredConnection>;
    if (parsed.kind !== 'qorex-evm' && parsed.kind !== 'qorex-native') return null;
    return { kind: parsed.kind, address: typeof parsed.address === 'string' ? parsed.address : undefined };
  } catch {
    return null;
  }
}

export function clearStoredConnection(store: Pick<Storage, 'removeItem'>): void {
  try {
    store.removeItem(CONNECTION_STORAGE_KEY);
  } catch {
    // Already gone.
  }
}

export interface PickedProvider {
  provider: Eip1193Provider;
  source: ProviderSource;
  /** Wallet display name, when the discovery channel supplies one. */
  name: string;
}

export interface WindowProviders {
  qorexEvm?: Eip1193Provider;
  ethereum?: Eip1193Provider;
}

export function isQorexAnnouncement(a: ProviderAnnouncement): boolean {
  return a.info?.rdns === QOREX_RDNS;
}

/**
 * Provider selection order: QoreX via EIP-6963 first, then
 * `window.qorex.evm`, then generic `window.ethereum`. QoreX wins even when
 * a generic wallet announced first — the generic one cannot see Diana keys.
 */
export function pickProvider(
  announcements: ProviderAnnouncement[],
  windowProviders: WindowProviders = {},
): PickedProvider | null {
  const qorex = announcements.find(isQorexAnnouncement);
  if (qorex) {
    return { provider: qorex.provider, source: 'qorex-eip6963', name: qorex.info.name || 'QoreX' };
  }
  if (windowProviders.qorexEvm) {
    return { provider: windowProviders.qorexEvm, source: 'qorex-window', name: 'QoreX' };
  }
  const generic = announcements.find((a) => !isQorexAnnouncement(a));
  if (generic) {
    return { provider: generic.provider, source: 'ethereum', name: generic.info.name || 'Wallet' };
  }
  if (windowProviders.ethereum) {
    return { provider: windowProviders.ethereum, source: 'ethereum', name: 'Wallet' };
  }
  return null;
}

/** Parse a chain id as returned by `eth_chainId`: '0x2648', '9800', or 9800. */
export function parseChainId(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const s = value.trim();
  if (!s) return null;
  const n = s.startsWith('0x') || s.startsWith('0X') ? parseInt(s, 16) : parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
}

export function isDianaChain(chainId: number | null): boolean {
  return chainId === DIANA_CHAIN_ID;
}

export function isQorexSource(source: ProviderSource): boolean {
  return source === 'qorex-eip6963' || source === 'qorex-window' || source === 'qorex-native';
}

export interface WalletErrorShape {
  code?: number | string;
  message?: string;
}

/** Human-readable translation of wallet errors (EIP-1193 codes). */
export function translateWalletError(error: unknown): string {
  const e = (error ?? {}) as WalletErrorShape;
  const code = typeof e.code === 'string' ? Number(e.code) : e.code;
  switch (code) {
    case 4001:
      // A rejection is the user changing their mind, not a failure of the
      // site or the wallet — say so in plain words, with no blame.
      return 'You closed the wallet without connecting. Nothing changed.';
    case 4100:
      return 'QoreX refused the request from this site (4100). Key management and network switching are not allowed from a website — switch to Diana testnet inside QoreX instead.';
    case 4200:
      return 'This wallet does not support the requested method (4200).';
    case 4902:
      return 'Unknown chain (4902). Add Diana testnet (chain id 9800) in your wallet and try again.';
    default:
      return e.message ? `Could not connect: ${e.message}` : 'Could not connect to the wallet — no reason was given. Try again.';
  }
}

/**
 * Switch a GENERIC wallet to Diana (9800). Callers must NOT call this for
 * QoreX: QoreX refuses it with 4100 and the user must switch in-app.
 */
export async function switchToDiana(provider: Eip1193Provider): Promise<void> {
  await provider.request({
    method: 'wallet_switchEthereumChain',
    params: [{ chainId: DIANA_CHAIN_ID_HEX }],
  });
}

export async function requestAccounts(provider: Eip1193Provider): Promise<string[]> {
  const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as unknown;
  if (!Array.isArray(accounts)) return [];
  return accounts.filter((a): a is string => typeof a === 'string');
}

export async function readProviderChainId(provider: Eip1193Provider): Promise<number | null> {
  const raw = (await provider.request({ method: 'eth_chainId' })) as string | number | null;
  return parseChainId(raw);
}

/**
 * Collect EIP-6963 announcements already dispatched plus any that arrive
 * within `waitMs`. Safe to call in the browser only; returns [] server-side.
 * The component keeps listening afterwards for late announcements.
 */
export function discoverProviders(
  waitMs = 300,
  target: Pick<Window, 'addEventListener' | 'removeEventListener' | 'dispatchEvent'> = window,
): Promise<ProviderAnnouncement[]> {
  if (typeof window === 'undefined') return Promise.resolve([]);
  const found: ProviderAnnouncement[] = [];
  const seen = new Set<string>();
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<ProviderAnnouncement>).detail;
    if (!detail?.info?.uuid || seen.has(detail.info.uuid)) return;
    seen.add(detail.info.uuid);
    found.push(detail);
  };
  target.addEventListener('eip6963:announceProvider', handler as EventListener);
  target.dispatchEvent(new CustomEvent('eip6963:requestProvider'));
  return new Promise((resolve) => {
    window.setTimeout(() => {
      target.removeEventListener('eip6963:announceProvider', handler as EventListener);
      resolve(found);
    }, waitMs);
  });
}

/** Read the window fallbacks (`window.qorex.evm`, `window.ethereum`). */
export function readWindowProviders(w: unknown): WindowProviders {
  const win = (w ?? {}) as {
    qorex?: { evm?: Eip1193Provider };
    ethereum?: Eip1193Provider;
  };
  return { qorexEvm: win.qorex?.evm, ethereum: win.ethereum };
}

/**
 * Poll `read` until `isReady` is true, or `timeoutMs` passes. The QoreX
 * extension can inject `window.qorex` a moment after the page loads, so a
 * single synchronous read misses it — poll for ~1.5s instead of giving up.
 * `sleep` is injectable so vitest can run it instantly.
 */
export async function pollFor<T>(
  read: () => T | undefined | null,
  isReady: (value: T | undefined | null) => boolean,
  timeoutMs = 1500,
  intervalMs = 100,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<T | undefined | null> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = read();
    if (isReady(value)) return value;
    if (Date.now() >= deadline) return value;
    await sleep(Math.min(intervalMs, Math.max(0, deadline - Date.now())));
  }
}

/** Poll for the QoreX native provider (`window.qorex.native`), late injection included. */
export function pollForQorexNative(
  timeoutMs = 1500,
  readNative: () => QorexNativeProvider | undefined = getQorexNative,
): Promise<QorexNativeProvider | undefined> {
  return pollFor(readNative, (v) => v !== undefined, timeoutMs).then((v) => v ?? undefined);
}

/** Poll for the QoreX EVM provider on `window.qorex.evm`, late injection included. */
export function pollForWindowQorexEvm(
  timeoutMs = 1500,
  readWindow: () => WindowProviders = () => readWindowProviders(window),
): Promise<Eip1193Provider | undefined> {
  return pollFor(readWindow, (v) => !!v?.qorexEvm, timeoutMs).then((v) => v?.qorexEvm);
}

export interface NativeQorexAddress {
  /** qor1… address as QoreX reports it. */
  bech32Address: string;
  /** The same address as a 0x address, for the pqcKeyStatus read. */
  hexAddress: string;
  /** Key algo as QoreX reports it ('secp256k1' for a native key). */
  algo?: string;
}

/**
 * Key algo of a native QoreX account (coin 118), per the installed
 * types: always 'secp256k1'. Verified live 29 Nov 2026: the active
 * account's algo is what tells the native lane apart from an Ethereum
 * (coin-60) account, whose algo is 'ethsecp256k1' — getKey returns
 * whichever account is active in QoreX, so the algo is the discriminator.
 */
export const NATIVE_KEY_ALGO = 'secp256k1';

/**
 * Connect the native lane (read-only): enable Diana, read the active key.
 * Returns both address forms. Throws a user-rejection error (4001) when the
 * user closes the prompt — translate it with `translateWalletError`.
 *
 * Refuses an Ethereum (coin-60) account at connect time, before any
 * signature is attempted: a coin-60 key can only sign with secp256k1, so
 * its signArbitrary answer would be a 64-byte signature the record
 * contract cannot use (see signatureToHex in lib/record.ts). The check
 * only refuses a KNOWN-DIFFERENT algo — a build that reports no algo at
 * all is still accepted, and the 64-byte backstop catches it if it signs
 * with the wrong key.
 */
export async function readNativeQorexAddress(
  native: Pick<QorexNativeProvider, 'enable' | 'getKey'>,
): Promise<NativeQorexAddress> {
  await native.enable(QORECHAIN_TESTNET_CHAIN_ID);
  const key = await native.getKey(QORECHAIN_TESTNET_CHAIN_ID);
  const algo = (key as { algo?: unknown }).algo;
  if (typeof algo === 'string' && algo !== NATIVE_KEY_ALGO) {
    throw new Error(
      `QoreX is on its Ethereum (coin-60) account (key algo ${algo}), which ` +
        'can only sign with secp256k1. Switch QoreX to your native QoreChain ' +
        'account — the one that owns this address — then connect again. The ' +
        'record needs a ML-DSA-87 signature (4,627 bytes), which only the ' +
        'native account can produce.',
    );
  }
  const hexAddress = toHexAddress(key.bech32Address);
  if (!hexAddress) throw new Error(`QoreX returned an address this page cannot read: ${key.bech32Address}`);
  return { bech32Address: key.bech32Address, hexAddress, algo: typeof algo === 'string' ? algo : undefined };
}

/**
 * Silent reconnect: accounts already connected to this site, no prompt.
 * `eth_accounts` never opens the wallet UI; an empty list means "not
 * connected", not an error.
 */
export async function readConnectedAccounts(provider: Eip1193Provider): Promise<string[]> {
  const accounts = (await provider.request({ method: 'eth_accounts' })) as unknown;
  if (!Array.isArray(accounts)) return [];
  return accounts.filter((a): a is string => typeof a === 'string');
}

/**
 * Ask QoreX to sign arbitrary bytes with the account's ML-DSA-87 key
 * (Pattern A). QoreX signs `"qorechain-msg-v1|<chainId>|" + data`.
 *
 * The installed @qorechain/qorex-types@0.1.0 declares this as
 * `Promise<never>` — "present but refused in current builds: rejects with
 * 'QoreX: signArbitrary not yet supported' before any prompt" — those
 * types are STALE. Day-1 probe A (29 Nov 2026) called exactly this
 * function on a native coin-118 account and got a 4,627-byte ML-DSA-87
 * signature, verified on chain with pqcVerify (tx B181F4AC8…). The call
 * goes through a cast because the types lie about the return; the
 * caller must translate a refusal with `translateSignArbitraryError`
 * (lib/record.ts): refusal is a human message, never a crash.
 *
 * NATIVE LANE ONLY: `native` must be `window.qorex.native` and `signer`
 * the native bech32 address from getKey — never the coin-60 EVM
 * account. QoreX signs with the key of the signer address passed: a
 * coin-60 signer returns a 64-byte secp256k1 signature, which
 * signatureToHex refuses. The connect step already refuses a coin-60
 * key (readNativeQorexAddress), so a 64-byte answer here means the
 * account changed after connecting.
 */
export async function requestSignArbitrary(
  native: Pick<QorexNativeProvider, 'signArbitrary'>,
  signerBech32: string,
  data: string,
): Promise<unknown> {
  const sign = (
    native as unknown as {
      signArbitrary: (
        chainId: string,
        signer: string,
        data: string,
      ) => Promise<unknown>;
    }
  ).signArbitrary.bind(native);
  return sign(QORECHAIN_TESTNET_CHAIN_ID, signerBech32, data);
}
