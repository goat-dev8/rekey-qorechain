// Shared chain configuration for Rekey (testnet only: qorechain-diana, EVM 9800).
// This file is the SINGLE SOURCE OF TRUTH for every chain number, address
// and tx the web displays — the landing, /app, the receipt and the proof
// wall all read from here. No recorded number is handwritten in a second
// place (that duplication is what produced the doubled proof records).
// snapshot.json stays the committed fallback for LIVE reads only (block
// height / counter when the chain is unreachable).

export const EVM_RPC_URL = 'https://evm-testnet.qore.host';
export const EVM_CHAIN_ID = 9800;
export const EXPLORER_TX = 'https://explore.qore.network/tx/';
export const EXPLORER_ADDRESS = 'https://explore.qore.network/address/';
export const PQC_PRECOMPILE = '0x0000000000000000000000000000000000000a02';

/** PopGate demo contract — deployed to Diana, block 10941351 (docs/EVIDENCE.md). */
export const POPGATE_ADDRESS = '0x19632c1e3da259e19f049ed6a5090f40d7f4e797';
export const POPGATE_DEPLOY_TX = '0xdd87acead39907078e6a0cc1f28a6619dfdb627668bb549d419b31ed10daae5d';
export const POPGATE_DEPLOY_BLOCK = 10941351;
/** RekeyRegistry contract — v2 redeployed to Diana, block 10955915
 *  (docs/EVIDENCE.md). v1 (0x0501e1b9…) had no recordWithSignature. */
export const REGISTRY_ADDRESS = '0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd';
export const REGISTRY_DEPLOY_TX = '0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812';
export const REGISTRY_DEPLOY_BLOCK = 10955915;

/** REST reads go through /rest/* (Vercel rewrite / Vite dev proxy) because
 *  api-testnet has no CORS. Override with VITE_PROXY_URL for a custom proxy. */
export function restBase(): string {
  const env = (import.meta.env.VITE_PROXY_URL as string | undefined)?.replace(/\/$/, '');
  return env && env.length > 0 ? env : '/rest';
}

/** The one account whose rotation is on record (RECORDED, tx 322794CE…).
 *  Used as the prefilled sample address in /app. */
export const SAMPLE_BECH32 = 'qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu';
export const SAMPLE_HEX = '0x4fd1348f5156eb49bd5d4511765317677e3795cc';
/** The recorded rotation, in full. */
export const ROTATION_TX =
  '322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D';
export const ROTATION_HEIGHT = 10940416;
export const ROTATION_TIME = '2026-11-29T00:50:13Z';
export const ROTATION_GAS_USED = 437189;
export const ROTATION_GAS_LIMIT = 600000;
export const ROTATION_FEE_UQOR = 60000;
export const ROTATION_FEE = '0.06 QOR';

/** Key sizes (ML-DSA-87): one public key, one signature. */
export const KEY_BYTES_LEN = 2592;
export const SIG_BYTES_LEN = 4627;

/** The legacy sample: recent signers walked newest-first through REST,
 *  2026-11-28 — the single canonical sample. 17 of 190 held a legacy key
 *  (possessionProven=false). No second sample exists on the page: the old
 *  "18 of 192 including the team's test account" variant is removed. */
export const SAMPLE_LEGACY = 17;
export const SAMPLE_TOTAL = 190;

/** The committed snapshot's registry counter (snapshot.json, captured
 *  2026-11-29T07:07:39Z) — the honest fallback when the live counter read
 *  fails: shown with a SNAPSHOT tag, never as a live number and never as
 *  a bare "—" next to a LIVE tag. */
export const SNAPSHOT_COUNT = 1;

/** The committed snapshot (snapshot.json, captured 2026-11-29T07:07:39Z) —
 *  the fallback block height when the live read fails. */
export const SNAPSHOT_BLOCK = 10956445;
export const SNAPSHOT_CAPTURED_AT = '2026-11-29T07:07:39Z';

/** The live `rekey status` run on the sample account (2026-11-29): the
 *  account rotated again after 322794CE, so the key on chain now differs
 *  from the rotation's key. */
export const STATUS_RUN_BLOCK = 10943231;
export const SAMPLE_CREATED_HEIGHT = 10940395;
export const CURRENT_KEY_FP = '9db6845363569d61';

/** The legacy account that has never rotated (possession_proven=false on
 *  both the precompile and REST). Used by the Story step 1 and /app sample. */
export const LEGACY_BECH32 = 'qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz';
export const LEGACY_HEX = '0xb9c49f02fbcfad4390a255f5647410e2e38d0d48';

/** Live evidence txs for the proof wall (docs/EVIDENCE.md). */
export const RECORD_TX = '0x2f629da4060985d9a0e81c919b2b24905ca1c7e9b2b3871816b5f8aaa947533c';
export const REJECT_TX = '0x9fcbb451b727e5ad7060dd3bc3be48252511361aed41c64c5e0f2431ee7e6873';
export const PASS_TX = '0x45cb0b5c5fad4cfe6ce3d78518f96714aae94c7e5e9b58861998c414b4ad9133';
/** PopGate's revert reason for a key registered without proof of possession
 *  — the exact string the gate returns on chain (REJECT_TX reverted with
 *  it). Single source for the hero, the gate demo and the status verdict. */
export const GATE_REJECT_REASON = 'The key was registered without a proof of possession';
export const RECORD_BLOCK = 10955920;
export const REJECT_BLOCK = 10941447;
export const PASS_BLOCK = 10941449;

/** Key hashes of the rotation's keys, verified verbatim against the rotation
 *  tx itself (MsgRotatePQCKey: old_public_key / new_public_key, 2,592 bytes
 *  each; both signatures are 4,627 bytes). keccak256 of the exact key bytes. */
export const PROVEN_KEY_KECCAK = '0x5f91ee567b07492abc34b325506abb8c867d21ab43cb25bc96c96fac01aba8b7';
export const LEGACY_KEY_KECCAK = '0x461f317375370dd41bc7cd06f8a9aacdabde6fa551f2ee2b92c78d83a827adcb';
/** sha256 fingerprints (first 16 hex) of the same keys — what `rekey status`
 *  and `rekey upgrade` print. */
export const PROVEN_KEY_FP = '3fbb011c27e9d3a3';
export const LEGACY_KEY_FP = '61d3243859873154';
