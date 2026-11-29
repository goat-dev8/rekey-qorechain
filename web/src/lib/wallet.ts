// Wallet discovery + connection logic for Rekey (testnet only: Diana, EVM 9800).
//
// Facts (docs.qorechain.io/qorex/dapp-integration):
// - QoreX NEVER sets `window.ethereum`. Discovery is EIP-6963 with
//   rdns === 'network.qore.qorex'; the fallback is `window.qorex?.evm`,
//   then generic `window.ethereum`.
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

export type ProviderSource = 'qorex-eip6963' | 'qorex-window' | 'ethereum';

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
  return source === 'qorex-eip6963' || source === 'qorex-window';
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
      return 'Connection rejected in the wallet. Nothing was connected — try again when you are ready.';
    case 4100:
      return 'QoreX refused the request from this site (4100). Key management and network switching are not allowed from a website — switch to Diana testnet inside QoreX instead.';
    case 4200:
      return 'This wallet does not support the requested method (4200).';
    case 4902:
      return 'Unknown chain (4902). Add Diana testnet (chain id 9800) in your wallet and try again.';
    default:
      return e.message ? `Wallet error: ${e.message}` : 'The wallet returned an unknown error.';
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
