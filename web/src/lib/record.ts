// Signed record (Pattern A) helpers for Rekey — the "Record it" step.
//
// The record text the owner's key signs, exactly:
//   rekey:record|<0x address>|<0x keccak256(current proven pubkey)>
// QoreX signArbitrary signs `"qorechain-msg-v1|qorechain-diana|" + text`
// with the account's ML-DSA-87 key; RekeyRegistry.recordWithSignature
// rebuilds those exact bytes on chain and checks them with pqcVerify.
//
// VERIFIED LIVE (29 Nov 2026, day-1 probe A): QoreX's native lane DID
// sign — a 4,627-byte ML-DSA-87 signature from
// `window.qorex.native.signArbitrary('qorechain-diana', <native qor1>,
// <data>)`, verified three ways including on-chain pqcVerify = TRUE
// (tx B181F4AC85307AACD9699C1A3942A4A0961A599A24D03E9E4099D914AC46E51D).
// The installed @qorechain/qorex-types@0.1.0 still declares signArbitrary
// as `Promise<never>` ("present but refused in current builds") — those
// types are STALE; the call goes through a cast (see wallet.ts) and a
// refusal in a current build is an outdated QoreX, not the norm.
//
// What signArbitrary RETURNS (verified live, same day, native AND
// coin-60 signers): the hybrid object
//   { signatureType: 'ml-dsa-87-hybrid',
//     classical: { keyType, publicKey, signature },  // 64-byte secp
//     pq: { algorithmId: 1, signature },             // 4627-byte ML-DSA-87, base64
//     pub_key, signature }
// The record needs the POST-QUANTUM part ONLY: `pq.signature` (base64).
// The top-level `signature` field is the 64-byte CLASSICAL signature —
// taking it is the trap that returns "64 bytes" instead of 4627 (that
// is what a neighbouring flow hit). signatureToHex below takes
// `pq.signature` and never the top-level field.
//
// A coin-60 (Ethereum) account CAN produce the ML-DSA-87 signature:
// verified live 29 Nov 2026, its `pq.signature` (4,627 bytes) passed
// on-chain pqcVerify = TRUE against its registered key (tampered
// message = FALSE). Its key must be registered first — registration
// happens on the account's first send. So no account is refused at
// connect time for being coin-60; the requirement is the signature
// itself, and the contract is the final authority on it.
import { keccak256 } from 'ethers/crypto';
import { getBytes, hexlify } from 'ethers/utils';
import { mldsa87 } from '@qorechain/pqc';

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * Decode standard base64 to bytes. Implemented by hand (no atob /
 * Buffer / ethers.decodeBase64): the page runs in a browser, the tests
 * run under jsdom, and ethers' decoder trips over the realm boundary
 * there — this one works in both.
 */
export function decodeBase64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 !== 0) {
    throw new Error('not valid base64');
  }
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const v0 = B64_ALPHABET.indexOf(clean[i]);
    const v1 = B64_ALPHABET.indexOf(clean[i + 1]);
    const v2 = clean[i + 2] === '=' ? 0 : B64_ALPHABET.indexOf(clean[i + 2]);
    const v3 = clean[i + 3] === '=' ? 0 : B64_ALPHABET.indexOf(clean[i + 3]);
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) throw new Error('not valid base64');
    const n = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    bytes.push((n >> 16) & 0xff);
    if (clean[i + 2] !== '=') bytes.push((n >> 8) & 0xff);
    if (clean[i + 3] !== '=') bytes.push(n & 0xff);
  }
  return new Uint8Array(bytes);
}

/** The record text prefix, and the full text shape. */
export const RECORD_TEXT_PREFIX = 'rekey:record';
/** What QoreX prepends before signing (ADR-36, Diana chain id). */
export const SIGN_ARBITRARY_PREFIX = 'qorechain-msg-v1|qorechain-diana|';
/** The exact refusal an outdated QoreX build returns. */
export const SIGN_ARBITRARY_NOT_SUPPORTED =
  'QoreX: signArbitrary not yet supported';
/** ML-DSA-87 signature length in bytes. */
export const RECORD_SIG_BYTES_LEN = 4627;

/** The message shown when QoreX refuses signArbitrary in this build. */
export const SIGN_ARBITRARY_REFUSED_MESSAGE =
  'QoreX refused signArbitrary in this build ("QoreX: signArbitrary not ' +
  'yet supported"). Signing is verified live on current QoreX builds — ' +
  'day-1 probe A (29 Nov 2026) produced a 4,627-byte ML-DSA-87 signature ' +
  'and the chain verified it with pqcVerify (tx B181F4AC8…). Update QoreX ' +
  'and try again.';
/** The message shown when QoreX returns only a secp256k1 signature. */
export const SECP_SIGNATURE_MESSAGE =
  'QoreX returned only a secp256k1 signature (64 bytes) — no post-quantum ' +
  'signature came back. That happens when the signing key has no registered ' +
  'ML-DSA-87 key yet (a key registers on its first send). The record needs ' +
  'an ML-DSA-87 signature (4,627 bytes), so nothing was submitted.';

const HEX_ADDRESS = /^0x[0-9a-f]{40}$/;
const HEX_HASH = /^0x[0-9a-f]{64}$/;

export function isHexAddress(value: string): boolean {
  return HEX_ADDRESS.test(value);
}

export function isHexHash(value: string): boolean {
  return HEX_HASH.test(value);
}

/**
 * Build the exact record text for an account + its current proven key.
 * Both inputs are normalised to lowercase; anything else throws.
 */
export function buildRecordText(
  accountHex: string,
  pubkeyHashHex: string,
): string {
  const account = accountHex.toLowerCase();
  const hash = pubkeyHashHex.toLowerCase();
  if (!isHexAddress(account)) {
    throw new Error(`not a 0x address: ${accountHex}`);
  }
  if (!isHexHash(hash)) {
    throw new Error(`not a 0x 32-byte hash: ${pubkeyHashHex}`);
  }
  return `${RECORD_TEXT_PREFIX}|${account}|${hash}`;
}

/** keccak256 of the current proven public key, as a 0x hash. */
export function pubkeyHashOf(pubkey: Uint8Array): string {
  return keccak256(pubkey);
}

/** Parse a record text back into its parts; null when it is not one. */
export function parseRecordText(text: string): {
  account: string;
  newKeyHash: string;
} | null {
  const parts = text.split('|');
  if (parts.length !== 3 || parts[0] !== RECORD_TEXT_PREFIX) return null;
  const [_, account, newKeyHash] = parts;
  if (!isHexAddress(account.toLowerCase())) return null;
  if (!isHexHash(newKeyHash.toLowerCase())) return null;
  return { account: account.toLowerCase(), newKeyHash: newKeyHash.toLowerCase() };
}

/** The exact bytes QoreX signs: prefix + record text, UTF-8. The
 *  copy into a fresh Uint8Array matters: under jsdom, TextEncoder
 *  returns a cross-realm Uint8Array, which @qorechain/pqc rejects
 *  with "message must be a Uint8Array" — a plain copy is this
 *  realm's Uint8Array. Harmless in a real browser. */
export function prefixedRecordBytes(text: string): Uint8Array {
  return new Uint8Array(new TextEncoder().encode(SIGN_ARBITRARY_PREFIX + text));
}

/** True when the error is QoreX refusing signArbitrary in this build. */
export function isSignArbitraryNotSupported(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return message.includes('signArbitrary not yet supported');
}

/** True when the error is a secp256k1-only signature (no ML-DSA-87 key). */
export function isWrongKeySignatureError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return message.includes('only a secp256k1 signature (64 bytes)');
}

/** Human-readable translation of a signArbitrary failure. */
export function translateSignArbitraryError(error: unknown): string {
  if (isWrongKeySignatureError(error)) {
    return error instanceof Error ? error.message : SECP_SIGNATURE_MESSAGE;
  }
  if (isSignArbitraryNotSupported(error)) return SIGN_ARBITRARY_REFUSED_MESSAGE;
  const e = (error ?? {}) as { code?: number | string; message?: string };
  const code = typeof e.code === 'string' ? Number(e.code) : e.code;
  if (code === 4001) {
    return 'You closed QoreX without signing. Nothing changed.';
  }
  return e.message
    ? `Could not sign the record: ${e.message}`
    : 'Could not sign the record — no reason was given. Try again.';
}

/**
 * The hybrid object current QoreX builds return from signArbitrary
 * (verified live 29 Nov 2026, native and coin-60 signers alike).
 * `pq.signature` is the 4,627-byte ML-DSA-87 signature (base64);
 * the top-level `signature` is the 64-byte classical one.
 */
export interface QorexHybridSignature {
  signatureType?: string;
  classical?: { keyType?: string; publicKey?: string; signature?: string };
  pq?: { algorithmId?: number; signature?: string };
  signature?: string;
}

function isHybridSignature(value: unknown): value is QorexHybridSignature {
  return (
    typeof value === 'object' &&
    value !== null &&
    ('pq' in value || 'classical' in value || 'signatureType' in value)
  );
}

/**
 * Normalise whatever QoreX returns for signArbitrary into a 0x hex
 * signature (4627 bytes). Accepts the current hybrid object (takes
 * `pq.signature`, base64 — never the top-level `signature` field, which
 * is the 64-byte classical signature), a raw Uint8Array / number[] of
 * 4,627 bytes (older builds), or a 0x hex string; anything else throws
 * — the page never guesses at a signature format.
 *
 * A 64-byte answer is not a short ML-DSA-87 signature: it is the
 * secp256k1 signature, returned on its own when QoreX signs with a key
 * that has no registered ML-DSA-87 key. It is refused with guidance to
 * switch to the native account, not silently submitted to the relayer
 * (the chain would reject it anyway).
 */
export function signatureToHex(signature: unknown): string {
  let hex: string;
  if (isHybridSignature(signature)) {
    const pqB64 = signature.pq?.signature;
    if (typeof pqB64 === 'string' && pqB64.trim().length > 0) {
      let bytes: Uint8Array;
      try {
        bytes = decodeBase64ToBytes(pqB64.trim());
      } catch {
        throw new Error(
          'QoreX returned a post-quantum signature this page cannot decode.',
        );
      }
      if (bytes.length === RECORD_SIG_BYTES_LEN) {
        return hexlify(bytes);
      }
      throw new Error(
        `QoreX returned a ${bytes.length}-byte post-quantum signature; a ML-DSA-87 signature is ${RECORD_SIG_BYTES_LEN} bytes.`,
      );
    }
    // No post-quantum part at all — only the classical signature is
    // present. That is the 64-byte trap, not a usable answer.
    throw new Error(SECP_SIGNATURE_MESSAGE);
  }
  if (signature instanceof Uint8Array) {
    hex = hexlify(signature);
  } else if (
    Array.isArray(signature) &&
    signature.every((b) => typeof b === 'number')
  ) {
    hex = hexlify(new Uint8Array(signature as number[]));
  } else if (typeof signature === 'string' && signature.startsWith('0x')) {
    hex = signature.toLowerCase();
  } else {
    throw new Error(
      'QoreX returned a signature in a format this page cannot read.',
    );
  }
  const len = getBytes(hex).length;
  if (len === 64) {
    throw new Error(SECP_SIGNATURE_MESSAGE);
  }
  if (len !== RECORD_SIG_BYTES_LEN) {
    throw new Error(
      `QoreX returned a ${len}-byte signature; a ML-DSA-87 signature is ${RECORD_SIG_BYTES_LEN} bytes.`,
    );
  }
  return hex;
}

/** The relayer's own verdict, told apart from a gateway failure: thrown
 *  when a 502/503/504 carries the relayer's JSON {error} body. It is
 *  never retried — the relayer already decided. */
export class RelayerRefusal extends Error {}

/** How many times a relayer call is attempted in total (first try + retries). */
export const RELAYER_MAX_ATTEMPTS = 4;
/** Backoff between relayer attempts. The Render proxy answers a fast 502
 *  while the service is waking, and a wake takes tens of seconds, so the
 *  waits grow (5s, 10s, 20s) instead of hammering a booting instance. */
export const RELAYER_RETRY_DELAYS_MS = [5_000, 10_000, 20_000];
/** One attempt is abandoned after this long — a waking service holds the
 *  request, and a hung attempt must not eat the whole retry budget. */
export const RELAYER_ATTEMPT_TIMEOUT_MS = 20_000;

export interface RelayerRetryOptions {
  attempts?: number;
  delaysMs?: number[];
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Statuses that mean "the request never reached the relayer" (or the
 *  gateway in front of it) — safe to retry. A 4xx is the relayer's own
 *  verdict and is never retried. */
function isRetryableStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

/**
 * Fetch against the record relayer with a per-attempt timeout and a
 * retry loop for the failures a waking Render service produces
 * (N-3, 29 Nov 2026: fast 502s from the Render proxy, then 200 once
 * the service was back — a record attempt inside that window used to
 * fail outright).
 *
 * Retried: the fetch throwing (network down, attempt timed out) and a
 * 502/503/504 whose body is NOT the relayer's JSON {error} (the Render
 * proxy's Bad Gateway page — the request never reached the service).
 * Never retried: any other status, and a 502/503/504 whose body IS the
 * relayer's JSON {error} — that is the relayer speaking, so a
 * RelayerRefusal carrying its message is thrown at once.
 * When every attempt is retryable and fails, the "could not be reached"
 * error is thrown (the caller turns it into the keep-your-signature
 * message).
 */
export async function fetchRelayerWithRetry(
  url: string,
  init: RequestInit | undefined,
  fetchFn: typeof fetch,
  options: RelayerRetryOptions = {},
): Promise<Response> {
  const attempts = options.attempts ?? RELAYER_MAX_ATTEMPTS;
  const delays = options.delaysMs ?? RELAYER_RETRY_DELAYS_MS;
  const timeoutMs = options.timeoutMs ?? RELAYER_ATTEMPT_TIMEOUT_MS;
  const sleep = options.sleep ?? defaultSleep;
  for (let i = 0; i < attempts; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res: Response;
    try {
      // keepalive: the probe/submit is background work whose answer is
      // only displayed, never blocking — a navigation must not turn it
      // into an ERR_ABORTED failed request (R-5: the same abort noise
      // the landing probe used to produce, now on the relayer probe).
      // keepalive lets it finish after the navigation instead; the
      // answer is simply ignored if the component is gone.
      res = await fetchFn(url, { ...init, signal: ctrl.signal, keepalive: true });
    } catch {
      clearTimeout(timer);
      if (i < attempts - 1) {
        await sleep(delays[Math.min(i, delays.length - 1)] ?? 0);
        continue;
      }
      break;
    }
    clearTimeout(timer);
    if (!isRetryableStatus(res.status)) return res;
    let bodyText = '';
    try {
      bodyText = typeof res.text === 'function' ? await res.text() : '';
    } catch {
      bodyText = '';
    }
    let relayerError: string | null = null;
    try {
      const parsed = JSON.parse(bodyText) as { error?: unknown };
      if (parsed && typeof parsed.error === 'string') {
        relayerError = parsed.error;
      }
    } catch {
      // Not JSON — the proxy's Bad Gateway page, not the relayer.
    }
    if (relayerError !== null) throw new RelayerRefusal(relayerError);
    if (i < attempts - 1) {
      await sleep(delays[Math.min(i, delays.length - 1)] ?? 0);
      continue;
    }
    break;
  }
  throw new Error(
    `The record relayer could not be reached after ${attempts} tries — ` +
      'a waking service can take a minute to come up.',
  );
}

/**
 * The relayer's own address, for the liveness probe. N-6 (29 Nov
 * 2026, round 3): the probe must hit the relayer DIRECTLY, not the
 * Vercel rewrite (/record-relay) — pass 3 caught the line reading
 * "live" off the rewrite while direct probes were 502ing. The
 * relayer answers Access-Control-Allow-Origin: *, so the browser may
 * call it cross-origin. The submit still goes through relayerBase()
 * (the rewrite), which is the path the record itself travels.
 */
export const RELAYER_DIRECT_URL =
  'https://rekey-record-relayer.onrender.com';

/** One health probe against one base URL. Shared by the direct and
 *  the proxy checks below: true only on 200 + {ok:true}; false when
 *  it answers anything else; null when it never answers (down or
 *  still waking after all retries). */
async function probeRelayerHealthAt(
  base: string,
  fetchFn: typeof fetch,
  retryOptions: RelayerRetryOptions,
): Promise<boolean | null> {
  let res: Response;
  try {
    res = await fetchRelayerWithRetry(
      `${base}/health`,
      undefined,
      fetchFn,
      retryOptions,
    );
  } catch {
    return null;
  }
  if (!res.ok) return false;
  try {
    const json = (await res.json()) as { ok?: unknown };
    return json.ok === true;
  } catch {
    return false;
  }
}

/**
 * GET the relayer's /health DIRECTLY (RELAYER_DIRECT_URL) with the
 * same retry as a submit: true only on 200 + {ok:true}; false when it
 * answers anything else; null when it never answers (down or still
 * waking after all retries). N-6 round 3: this is the only probe the
 * "live" line may rest on — the Vercel rewrite can answer while the
 * service behind it is 502ing.
 */
export async function fetchRelayerHealth(
  fetchFn: typeof fetch = fetch,
  retryOptions: RelayerRetryOptions = {},
): Promise<boolean | null> {
  return probeRelayerHealthAt(RELAYER_DIRECT_URL, fetchFn, retryOptions);
}

/** What the RecordPanel liveness line may claim. 'live' means the
 *  direct probe answered 200 + {ok:true}; 'proxy-only' means direct
 *  failed but the Vercel rewrite answered — the relayer may still be
 *  reachable for a submit, but "live" would be a lie; 'down' means
 *  neither answered. */
export type RelayerLiveness = 'live' | 'proxy-only' | 'down';

/**
 * The full liveness verdict: direct first, then the Vercel rewrite
 * as a fallback. The line reads "live" only on a direct 200 (N-6
 * round 3); a proxy-only answer is reported honestly as such.
 */
export async function fetchRelayerHealthDetail(
  fetchFn: typeof fetch = fetch,
  retryOptions: RelayerRetryOptions = {},
): Promise<RelayerLiveness> {
  const direct = await probeRelayerHealthAt(
    RELAYER_DIRECT_URL,
    fetchFn,
    retryOptions,
  );
  if (direct === true) return 'live';
  const proxy = await probeRelayerHealthAt(
    relayerBase(),
    fetchFn,
    retryOptions,
  );
  if (proxy === true) return 'proxy-only';
  return 'down';
}

/**
 * Where the record relayer lives. `VITE_RELAYER_URL` (set in Vercel once
 * the relayer service exists) wins; otherwise the same-origin
 * `/record-relay` path, which needs a Vercel rewrite to the relayer
 * service — until that exists, submitting shows "relayer not configured"
 * instead of pretending to work.
 */
export function relayerBase(): string {
  const env = (import.meta.env.VITE_RELAYER_URL as string | undefined)
    ?.trim()
    .replace(/\/$/, '');
  return env && env.length > 0 ? env : '/record-relay';
}

export interface RecordSubmission {
  account: string;
  data: string;
  signature: string;
}

/**
 * The message shown when the signature does not match the current
 * proven key. Stale-signer finding, outside-user sim R2 (29 Nov 2026,
 * docs/EVIDENCE.md): after a rotation, QoreX `signArbitrary` keeps
 * signing with the PRE-rotation key — the fresh signature verifies
 * against the old key and fails against the new one, and on-chain
 * `verifyRecord` is false while `statusOf` reads the new key as
 * proven. The relayer and the contract are behaving correctly; the
 * record can never succeed from that signature, so the page refuses
 * it here instead of spending a relayer attempt on a generic 400.
 */
export const STALE_SIGNER_MESSAGE =
  'QoreX signed this record with the key from before your rotation — ' +
  'the signature does not match your current proven key, so the chain ' +
  'would refuse it and nothing was submitted. Record before you rotate, ' +
  'or sign again once QoreX is using the current key.';

/**
 * Verify a record signature client-side against the current proven
 * public key (the `statusOf` / `pqcKeyStatus` key the page checked),
 * using the same library the CLI uses (`@qorechain/pqc` 0.2.3,
 * `mldsa87.verify`) over the exact bytes QoreX signs
 * (`prefixedRecordBytes`). No new crypto: the verifier is the
 * library, the message is the record text, the key is the proven one.
 * Never throws — a malformed key, signature or text is simply false,
 * so a bad input can never slip past the gate as a crash.
 */
export function verifyRecordSignature(
  pubkey: Uint8Array,
  recordText: string,
  signatureHex: string,
): boolean {
  try {
    if (!(pubkey instanceof Uint8Array) || pubkey.length !== 2592) {
      return false;
    }
    // Copy into this realm's Uint8Array (see prefixedRecordBytes):
    // keys and signatures arriving from ethers / the wallet can be
    // cross-realm under jsdom, and mldsa87.verify checks instanceof.
    const key = new Uint8Array(pubkey);
    const sig = new Uint8Array(getBytes(signatureHex));
    if (sig.length !== RECORD_SIG_BYTES_LEN) return false;
    return mldsa87.verify(key, prefixedRecordBytes(recordText), sig);
  } catch {
    return false;
  }
}

/** A record submission plus the current proven key to check it against. */
export interface VerifiedRecordSubmission extends RecordSubmission {
  pubkey: Uint8Array;
}

/**
 * The gated submit: verify the signature against the current proven
 * key first, and only then POST to the relayer. A stale-signer
 * signature throws STALE_SIGNER_MESSAGE and the relayer is never
 * called — no POST, no wasted attempt, no generic 400 for the user
 * to decode. A matching signature goes through `submitRecord`
 * unchanged: the success path is exactly the old one.
 */
export async function submitVerifiedRecord(
  submission: VerifiedRecordSubmission,
  fetchFn: typeof fetch = fetch,
  retryOptions: RelayerRetryOptions = {},
): Promise<{ txHash: string }> {
  if (
    !verifyRecordSignature(
      submission.pubkey,
      submission.data,
      submission.signature,
    )
  ) {
    throw new Error(STALE_SIGNER_MESSAGE);
  }
  // The proven key is only for the local check — strip it before the
  // POST so the relayer body stays exactly {account, data, signature}.
  const { pubkey: _checkedPubkey, ...record } = submission;
  return submitRecord(record, fetchFn, retryOptions);
}

/** A record submission without a signature: just the account. The
 *  unsigned `record()` path — the escape hatch for the stale-signer
 *  dead end (R2, 29 Nov 2026): after a rotation QoreX keeps signing
 *  with the pre-rotation key, so no signature from that wallet can
 *  ever verify against the current proven key. The contract's
 *  unsigned record() only checks that the current key IS proven, so
 *  the relayer can still record the upgrade from its own key.
 *  Honest limit: an unsigned record proves the key is proven, not
 *  that the requester holds it — anyone can record any proven
 *  account, and the counter counts proven keys, not owner proofs. */
export interface UnsignedRecordSubmission {
  account: string;
}

/** The message shown when the live relayer predates the unsigned
 *  endpoint (it answers 404 "unknown path"): the panel must say the
 *  relayer needs a redeploy, not surface the generic 404. */
export const UNSIGNED_PATH_NOT_LIVE_MESSAGE =
  'The record relayer running live does not offer the unsigned path ' +
  'yet — it needs a redeploy with the new endpoint. Try the signed ' +
  'record again, or try this again shortly.';

/**
 * Ask the relayer to submit the unsigned record() for an account.
 * Returns the tx hash. Same retry/error shape as submitRecord: a
 * RelayerRefusal is the relayer's own verdict and is surfaced
 * verbatim; an unreachable relayer after retries says so; a 404 is
 * a live relayer from before the unsigned endpoint shipped (see
 * UNSIGNED_PATH_NOT_LIVE_MESSAGE). No wallet, no signature — the
 * request carries only a public address.
 */
export async function submitUnsignedRecord(
  submission: UnsignedRecordSubmission,
  fetchFn: typeof fetch = fetch,
  retryOptions: RelayerRetryOptions = {},
): Promise<{ txHash: string }> {
  let res: Response;
  try {
    res = await fetchRelayerWithRetry(
      `${relayerBase()}/record-unsigned`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submission),
      },
      fetchFn,
      retryOptions,
    );
  } catch (err) {
    // A RelayerRefusal is the relayer's own verdict — surface it
    // verbatim. Anything else is the service being unreachable even
    // after retries; nothing was recorded, so say so.
    if (err instanceof RelayerRefusal) throw err;
    throw new Error(
      'The record relayer could not be reached. Nothing was recorded — try again.',
    );
  }
  let json: { txHash?: unknown; error?: unknown } = {};
  try {
    json = (await res.json()) as { txHash?: unknown; error?: unknown };
  } catch {
    // A non-JSON answer (e.g. the Vercel SPA fallback) means no relayer
    // is configured at this path.
    throw new Error(
      'The record relayer is not configured yet (no answer at ' +
        `${relayerBase()}/record-unsigned). Nothing was recorded.`,
    );
  }
  if (!res.ok) {
    // 404 "unknown path": a live relayer from before the unsigned
    // endpoint shipped — say so plainly instead of surfacing its
    // generic message.
    if (res.status === 404) throw new Error(UNSIGNED_PATH_NOT_LIVE_MESSAGE);
    throw new Error(
      typeof json.error === 'string'
        ? json.error
        : `The relayer refused the record (HTTP ${res.status}).`,
    );
  }
  if (typeof json.txHash !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(json.txHash)) {
    throw new Error(
      'The relayer answered without a transaction hash. Nothing was recorded.',
    );
  }
  return { txHash: json.txHash };
}

/**
 * Ask the relayer to submit recordWithSignature. Returns the tx hash.
 * The relayer can censor but never forge: the contract verifies the
 * signature on chain. Throws a human message on any failure.
 *
 * N-3 (29 Nov 2026): the Render service in front of the relayer answers
 * a fast 502 while it is waking (or restarting) — the request never
 * reaches the relayer. So the submit retries through
 * fetchRelayerWithRetry: a network failure or a 502/503/504 with a
 * non-JSON body (the Render proxy's own Bad Gateway page) is retried
 * with backoff. A 502/503/504 whose body IS the relayer's JSON {error}
 * is the relayer's own verdict (e.g. "redeploy pending", or a record
 * transaction that reverted after broadcast) — that is never retried:
 * re-broadcasting a reverted record would pay gas again for a record
 * the chain already refused. A 4xx is likewise never retried.
 */
export async function submitRecord(
  submission: RecordSubmission,
  fetchFn: typeof fetch = fetch,
  retryOptions: RelayerRetryOptions = {},
): Promise<{ txHash: string }> {
  let res: Response;
  try {
    res = await fetchRelayerWithRetry(
      `${relayerBase()}/record`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submission),
      },
      fetchFn,
      retryOptions,
    );
  } catch (err) {
    // A RelayerRefusal is the relayer's own verdict — surface it
    // verbatim. Anything else is the service being unreachable even
    // after retries; the signature is still valid, so say so.
    if (err instanceof RelayerRefusal) throw err;
    throw new Error(
      'The record relayer could not be reached. The signature is still ' +
        'valid — try again, or keep it and submit it later.',
    );
  }
  let json: { txHash?: unknown; error?: unknown } = {};
  try {
    json = (await res.json()) as { txHash?: unknown; error?: unknown };
  } catch {
    // A non-JSON answer (e.g. the Vercel SPA fallback) means no relayer
    // is configured at this path.
    throw new Error(
      'The record relayer is not configured yet (no answer at ' +
        `${relayerBase()}/record). The signature is still valid — try again once the relayer is deployed.`,
    );
  }
  if (!res.ok) {
    throw new Error(
      typeof json.error === 'string'
        ? json.error
        : `The relayer refused the record (HTTP ${res.status}).`,
    );
  }
  if (typeof json.txHash !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(json.txHash)) {
    throw new Error(
      'The relayer answered without a transaction hash. Nothing was recorded.',
    );
  }
  return { txHash: json.txHash };
}
