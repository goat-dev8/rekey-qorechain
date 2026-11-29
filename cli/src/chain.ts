// Chain reads for the Rekey companion CLI: REST (LCD) + EVM precompile.
//
// Every read carries its source and the block height it was read at, so the
// status output can show provenance on every card (see status.ts).
import { evmToQor, keccak256, qorToEvm } from "@qorechain/sdk";
import {
  EVM_RPC,
  PQC_KEY_STATUS_PRECOMPILE,
  PUBKEY_BYTES,
  REST_BASE,
} from "./constants.js";

export class ChainError extends Error {}

export interface ReadProvenance {
  source: string;
  /** Block height the read is from (Cosmos height for REST, EVM number for eth_call). */
  height: string;
}

export interface PqcKeyStatus {
  registered: boolean;
  algorithmId: number;
  /** Raw public key bytes; empty when unregistered. */
  pubkey: Uint8Array;
  possessionProven: boolean;
}

export interface RestAccount {
  found: boolean;
  possessionProven?: boolean;
  algorithmId?: number;
  algorithmName?: string;
  keyType?: string;
  classicalKeySource?: string;
  createdAtHeight?: string;
  migrationPublicKey?: string | null;
  /** Base64 public key from REST (may be absent). */
  publicKeyBase64?: string;
}

export interface StatusReads {
  evm: PqcKeyStatus & ReadProvenance;
  rest: RestAccount & ReadProvenance;
  authzGrants: { count: number; grants: unknown[] } & ReadProvenance;
  evmWindow: Record<string, unknown> & ReadProvenance;
  evmConsent: Record<string, unknown> & ReadProvenance;
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) {
    throw new ChainError(`GET ${url} -> HTTP ${res.status}`);
  }
  return res.json() as Promise<unknown>;
}

async function postJson(url: string, body: unknown): Promise<unknown> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new ChainError(`POST ${url} -> HTTP ${res.status}`);
  }
  return res.json() as Promise<unknown>;
}

/** Normalize a user-supplied address to both forms. Accepts qor1... / 0x... */
export function normalizeAddress(input: string): { qor: string; evm: string } {
  const s = input.trim();
  if (/^qor1[0-9a-z]{38}$/.test(s)) {
    return { qor: s.toLowerCase(), evm: qorToEvm(s).toLowerCase() };
  }
  if (/^0x[0-9a-fA-F]{40}$/.test(s)) {
    return { qor: evmToQor(s), evm: s.toLowerCase() };
  }
  throw new ChainError(
    "address must be a qor1... bech32 address or a 0x... 20-byte address",
  );
}

export async function latestRestHeight(): Promise<string> {
  const data = (await getJson(
    `${REST_BASE}/cosmos/base/tendermint/v1beta1/blocks/latest`,
  )) as { block?: { header?: { height?: string } } };
  const height = data?.block?.header?.height;
  if (!height) throw new ChainError("cannot read latest block height");
  return height;
}

export async function latestEvmBlock(): Promise<string> {
  const data = (await postJson(EVM_RPC, {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_blockNumber",
    params: [],
  })) as { result?: string };
  if (!data?.result) throw new ChainError("cannot read EVM block number");
  return String(BigInt(data.result));
}

/**
 * Call pqcKeyStatus(address) on the precompile via eth_call and decode the
 * 4-tuple (registered, algorithmId, pubkey, possessionProven).
 * An inactive / non-QoreChain address returns success with empty data — that
 * is read as unregistered, never as an error.
 */
export async function readPqcKeyStatusEvm(
  evmAddress: string,
): Promise<PqcKeyStatus & ReadProvenance> {
  const selector = keccak256(
    new TextEncoder().encode("pqcKeyStatus(address)"),
  ).slice(0, 4);
  const addrBytes = Buffer.from(evmAddress.slice(2), "hex");
  const data = Buffer.concat([
    Buffer.from(selector),
    Buffer.alloc(12, 0),
    addrBytes,
  ]);
  const res = (await postJson(EVM_RPC, {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_call",
    params: [{ to: PQC_KEY_STATUS_PRECOMPILE, data: `0x${data.toString("hex")}` }, "latest"],
  })) as { result?: string; error?: { message?: string } };
  if (res.error) throw new ChainError(`eth_call failed: ${res.error.message ?? "unknown"}`);
  const height = await latestEvmBlock();
  const source = `EVM eth_call ${PQC_KEY_STATUS_PRECOMPILE} @ ${EVM_RPC}`;
  const raw = (res.result ?? "0x").slice(2);
  if (raw.length === 0) {
    return {
      registered: false,
      algorithmId: 0,
      pubkey: new Uint8Array(0),
      possessionProven: false,
      source,
      height,
    };
  }
  const buf = Buffer.from(raw, "hex");
  if (buf.length < 128) {
    throw new ChainError(
      `pqcKeyStatus returned ${buf.length} bytes, expected at least 128`,
    );
  }
  const word = (i: number): bigint => buf.readBigUInt64BE(i * 32 + 24);
  const registered = word(0) !== 0n;
  const algorithmId = Number(word(1));
  const bytesOffset = Number(word(2));
  const possessionProven = word(3) !== 0n;
  if (bytesOffset + 32 > buf.length) {
    throw new ChainError("pqcKeyStatus bytes offset out of range");
  }
  const len = Number(buf.readBigUInt64BE(bytesOffset + 24));
  if (bytesOffset + 32 + len > buf.length) {
    throw new ChainError("pqcKeyStatus bytes length out of range");
  }
  const pubkey = new Uint8Array(
    buf.subarray(bytesOffset + 32, bytesOffset + 32 + len),
  );
  if (registered && pubkey.length !== 0 && pubkey.length !== PUBKEY_BYTES) {
    throw new ChainError(
      `registered key is ${pubkey.length} bytes, expected ${PUBKEY_BYTES}`,
    );
  }
  return { registered, algorithmId, pubkey, possessionProven, source, height };
}

/** Pure decoder for the pqcKeyStatus ABI return, used by unit tests. */
export function decodePqcKeyStatusReturn(rawHex: string): PqcKeyStatus {
  const raw = rawHex.startsWith("0x") ? rawHex.slice(2) : rawHex;
  if (raw.length === 0) {
    return {
      registered: false,
      algorithmId: 0,
      pubkey: new Uint8Array(0),
      possessionProven: false,
    };
  }
  const buf = Buffer.from(raw, "hex");
  if (buf.length < 128) {
    throw new ChainError(
      `pqcKeyStatus returned ${buf.length} bytes, expected at least 128`,
    );
  }
  const word = (i: number): bigint => buf.readBigUInt64BE(i * 32 + 24);
  const registered = word(0) !== 0n;
  const algorithmId = Number(word(1));
  const bytesOffset = Number(word(2));
  const possessionProven = word(3) !== 0n;
  const len = Number(buf.readBigUInt64BE(bytesOffset + 24));
  const pubkey = new Uint8Array(
    buf.subarray(bytesOffset + 32, bytesOffset + 32 + len),
  );
  return { registered, algorithmId, pubkey, possessionProven };
}

export async function readRestAccount(
  qorAddress: string,
): Promise<RestAccount & ReadProvenance> {
  const height = await latestRestHeight();
  const source = `REST GET ${REST_BASE}/qorechain/pqc/v1/account/{address}`;
  const data = (await getJson(
    `${REST_BASE}/qorechain/pqc/v1/account/${qorAddress}`,
  )) as {
    found?: boolean;
    account?: {
      possession_proven?: boolean;
      algorithm_id?: number;
      algorithm_name?: string;
      key_type?: string;
      classical_key_source?: string;
      created_at_height?: string;
      migration_public_key?: string | null;
      public_key?: string;
    };
  };
  const a = data?.account ?? {};
  return {
    found: data?.found === true,
    possessionProven: a.possession_proven,
    algorithmId: a.algorithm_id,
    algorithmName: a.algorithm_name,
    keyType: a.key_type,
    classicalKeySource: a.classical_key_source,
    createdAtHeight: a.created_at_height,
    migrationPublicKey: a.migration_public_key ?? null,
    publicKeyBase64: a.public_key,
    source,
    height,
  };
}

export async function readAuthzGrants(
  qorAddress: string,
): Promise<{ count: number; grants: unknown[] } & ReadProvenance> {
  const height = await latestRestHeight();
  const source = `REST GET ${REST_BASE}/cosmos/authz/v1beta1/grants/granter/{address}`;
  const data = (await getJson(
    `${REST_BASE}/cosmos/authz/v1beta1/grants/granter/${qorAddress}`,
  )) as { grants?: unknown[] };
  const grants = Array.isArray(data?.grants) ? data.grants : [];
  return { count: grants.length, grants, source, height };
}

export async function readEvmWindow(
  qorAddress: string,
): Promise<Record<string, unknown> & ReadProvenance> {
  const height = await latestRestHeight();
  const source = `REST GET ${REST_BASE}/qorechain/pqc/v1/evm_window/{address}`;
  const data = (await getJson(
    `${REST_BASE}/qorechain/pqc/v1/evm_window/${qorAddress}`,
  )) as Record<string, unknown>;
  return { ...data, source, height };
}

export async function readEvmConsent(
  qorAddress: string,
): Promise<Record<string, unknown> & ReadProvenance> {
  const height = await latestRestHeight();
  const source = `REST GET ${REST_BASE}/qorechain/pqc/v1/evm_delegation_consent/{address}`;
  const data = (await getJson(
    `${REST_BASE}/qorechain/pqc/v1/evm_delegation_consent/${qorAddress}`,
  )) as Record<string, unknown>;
  return { ...data, source, height };
}

/** Read every status input in parallel. */
export async function readAllStatus(
  qorAddress: string,
  evmAddress: string,
): Promise<StatusReads> {
  const [evm, rest, authzGrants, evmWindow, evmConsent] = await Promise.all([
    readPqcKeyStatusEvm(evmAddress),
    readRestAccount(qorAddress),
    readAuthzGrants(qorAddress),
    readEvmWindow(qorAddress),
    readEvmConsent(qorAddress),
  ]);
  return { evm, rest, authzGrants, evmWindow, evmConsent };
}

export interface CosmosAccountInfo {
  accountNumber: bigint;
  sequence: bigint;
}

export async function readCosmosAccount(qorAddress: string): Promise<CosmosAccountInfo> {
  const data = (await getJson(
    `${REST_BASE}/cosmos/auth/v1beta1/accounts/${qorAddress}`,
  )) as {
    account?: { account_number?: string; sequence?: string };
  };
  const a = data?.account;
  if (!a?.account_number || a.sequence === undefined) {
    throw new ChainError(`no Cosmos account found for ${qorAddress}`);
  }
  return {
    accountNumber: BigInt(a.account_number),
    sequence: BigInt(a.sequence),
  };
}
