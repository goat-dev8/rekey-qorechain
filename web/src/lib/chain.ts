import { Interface } from 'ethers/abi';
import { getBytes } from 'ethers/utils';
import { EVM_RPC_URL, POPGATE_ADDRESS, PQC_PRECOMPILE, REGISTRY_ADDRESS, restBase } from '../config';
import { toHexAddress } from './address';

export interface KeyStatus {
  registered: boolean;
  algorithmId: number;
  /** Raw public-key bytes (2,592 for ML-DSA-87). */
  pubkey: Uint8Array;
  possessionProven: boolean;
}

export interface AccountExtras {
  algorithmName?: string;
  keyType?: string;
  classicalKeySource?: string;
  createdAtHeight?: string;
  possessionProven?: boolean;
  grants: number;
  evmWindowLive: boolean;
  delegationConsentLive: boolean;
  delegationNonce?: string;
}

const STATUS_IFACE = new Interface([
  'function pqcKeyStatus(address) returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)',
]);
const PROVEN_IFACE = new Interface([
  'function isProven(address) returns (bool)',
  'function upgradeCount() returns (uint256)',
]);

export const PQC_KEY_STATUS_SELECTOR = STATUS_IFACE.getFunction('pqcKeyStatus')!.selector;

/**
 * Decode pqcKeyStatus return data with the empty-data guard from the docs:
 * inactive / non-QoreChain addresses return success with EMPTY data.
 * Returns null for empty data (caller renders "not registered / no data").
 * The precompile's `bytes pubkey` arrives as a 0x-hex string in ethers v6;
 * normalise to raw bytes (2,592 for ML-DSA-87).
 */
export function decodeKeyStatus(data: string): KeyStatus | null {
  if (!data || data === '0x' || data.length < 10) return null;
  const [registered, algorithmId, pubkey, possessionProven] =
    STATUS_IFACE.decodeFunctionResult('pqcKeyStatus', data) as unknown as [
      boolean,
      number,
      string | Uint8Array,
      boolean,
    ];
  const bytes =
    typeof pubkey === 'string'
      ? getBytes(pubkey)
      : new Uint8Array(pubkey as Uint8Array);
  return {
    registered,
    algorithmId: Number(algorithmId),
    pubkey: bytes,
    possessionProven,
  };
}

export function encodeKeyStatusCall(address: string): string {
  return STATUS_IFACE.encodeFunctionData('pqcKeyStatus', [address]);
}

async function ethCall(to: string, data: string): Promise<string> {
  const res = await fetch(EVM_RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }),
  });
  if (!res.ok) throw new Error(`eth_call HTTP ${res.status}`);
  const json = (await res.json()) as { result?: string; error?: { message: string } };
  if (json.error) throw new Error(json.error.message);
  return json.result ?? '0x';
}

export async function readKeyStatus(input: string): Promise<{ status: KeyStatus | null; hex: string }> {
  const hex = toHexAddress(input);
  if (!hex) throw new Error('Invalid address');
  const raw = await ethCall(PQC_PRECOMPILE, encodeKeyStatusCall(hex));
  return { status: decodeKeyStatus(raw), hex };
}

export async function readBlockNumber(): Promise<number | null> {
  try {
    const res = await fetch(EVM_RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
    });
    const json = (await res.json()) as { result?: string };
    return json.result ? parseInt(json.result, 16) : null;
  } catch {
    return null;
  }
}

/** PopGate demo. Returns null when the contract is not deployed yet — the
 *  UI shows "not deployed" honestly and never fakes a pass. */
export async function readPopGate(input: string): Promise<boolean | null> {
  if (!POPGATE_ADDRESS) return null;
  const hex = toHexAddress(input);
  if (!hex) throw new Error('Invalid address');
  const data = PROVEN_IFACE.encodeFunctionData('isProven', [hex]);
  const raw = await ethCall(POPGATE_ADDRESS, data);
  if (!raw || raw === '0x') return null;
  const [v] = PROVEN_IFACE.decodeFunctionResult('isProven', raw) as unknown as [boolean];
  return v;
}

/** Registry counter, read from chain. Null when not deployed / unreadable. */
export async function readUpgradeCount(): Promise<number | null> {
  if (!REGISTRY_ADDRESS) return null;
  try {
    const data = PROVEN_IFACE.encodeFunctionData('upgradeCount', []);
    const raw = await ethCall(REGISTRY_ADDRESS, data);
    if (!raw || raw === '0x') return null;
    const [v] = PROVEN_IFACE.decodeFunctionResult('upgradeCount', raw) as unknown as [bigint];
    return Number(v);
  } catch {
    return null;
  }
}

async function restJson<T>(path: string): Promise<T> {
  const res = await fetch(`${restBase()}${path}`);
  if (!res.ok) throw new Error(`REST ${res.status} ${path}`);
  return (await res.json()) as T;
}

/** REST extras for an account (bech32). Throws on network error — caller
 *  falls back to the committed snapshot. The four reads are independent,
 *  so they run in parallel: awaited one after another they stacked to
 *  ~8s of "Reading grants…" before any data appeared (harsh QA #15). */
export async function readAccountExtras(bech32: string): Promise<AccountExtras> {
  const [acct, grants, win, consent] = await Promise.all([
    restJson<{ account?: Record<string, unknown> }>(
      `/qorechain/pqc/v1/account/${bech32}`,
    ),
    restJson<{ grants?: unknown[] }>(
      `/cosmos/authz/v1beta1/grants/granter/${bech32}`,
    ).catch(() => ({ grants: [] as unknown[] })),
    restJson<{ live?: boolean }>(
      `/qorechain/pqc/v1/evm_window/${bech32}`,
    ).catch(() => ({ live: false })),
    restJson<{ live?: boolean; nonce?: string }>(
      `/qorechain/pqc/v1/evm_delegation_consent/${bech32}`,
    ).catch((): { live?: boolean; nonce?: string } => ({ live: false })),
  ]);
  const a = acct.account ?? {};
  return {
    algorithmName: a.algorithm_name as string | undefined,
    keyType: a.key_type as string | undefined,
    classicalKeySource: a.classical_key_source as string | undefined,
    createdAtHeight: a.created_at_height as string | undefined,
    possessionProven: a.possession_proven as boolean | undefined,
    grants: Array.isArray(grants.grants) ? grants.grants.length : 0,
    evmWindowLive: win.live === true,
    delegationConsentLive: consent.live === true,
    delegationNonce: consent.nonce as string | undefined,
  };
}
