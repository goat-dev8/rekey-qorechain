// Account-derivation detection for the Rekey companion CLI.
//
// One secp256k1 key renders as TWO different QoreChain addresses, and the
// wrong lane cannot sign for the account:
//
// - eth-native (coin-60): the 20 address bytes are
//   keccak256(uncompressedPubkey[1:])[12:], so `qor` == bech32 of the EVM
//   address. The on-chain registry is keyed by EVM address, so ONLY these
//   accounts are recordable there. They sign through the SDK's
//   `EthNativeSigner` (a plain secp256k1 direct signer is refused by the
//   chain with "pubKey does not match signer address").
// - coin-118 (legacy): the 20 address bytes are
//   ripemd160(sha256(compressedPubkey)), so `qor` is NOT the bech32 of the
//   account's EVM address. These accounts rotate fine through
//   `directSignerFromPrivateKey` + `signAndBroadcastHybrid`, but the
//   rotated account stays invisible to the registry (its classical key,
//   and therefore its address, never changes under rotation).
//
// Detection is computed from the key file's classical key, never trusted
// from a label: `unifiedAccountFromSeed` gives the eth-native address for
// the key, `directSignerFromPrivateKey` gives the coin-118 address. The
// two can never coincide for the same key (different hashes), so the
// answer is unambiguous; a key matching neither derivation is reported
// as unknown and the CLI refuses to broadcast with it.
//
// `unifiedAccountFromSeed` also derives a PQC keypair from a second
// secret, which detection does NOT need: the addresses it returns depend
// only on the classical key (verified live in a scratch probe — same
// cosmos/evm/publicKey for two different PQC secrets). Detection therefore
// passes a fixed all-zero dummy secret and discards the derived PQC
// keypair; the dummy is never a signing input. `buildEthNativeAccount`
// takes the account's REAL PQC keypair from the key file instead, and
// only uses a stored `pqc_secret_entropy` (gap-tooling key files) to
// verify the key file is self-consistent.
//
// Verified against the installed packages (read, not assumed):
// - @qorechain/sdk 0.14.0: `unifiedAccountFromSeed(seed32, {pqcSecret})`
//   returns `{privateKey, publicKey, cosmos, evm, svm, pqc}`; its
//   `EthNativeSigner` constructor reads only `account.cosmos`,
//   `account.privateKey`, `account.publicKey` and `account.pqc` — so a
//   manually built unified object with the key file's PQC keypair signs
//   exactly like a seed-derived one (proven offline in a scratch probe:
//   `EthNativeSigner.sign` over a real dual-signed rotate message
//   returns a 19,395-byte TxRaw; the same construction already rotated
//   live in `scripts/gap-new-accounts.mjs` step 5 and self-recorded in
//   `scripts/gap-self-record.mjs`).
// - The CLI never reads a mnemonic: this module takes raw key bytes only.
import {
  directSignerFromPrivateKey,
  EthNativeSigner,
  unifiedAccountFromSeed,
  type PqcKeypair,
  type UnifiedAccount,
} from "@qorechain/sdk";
import { REST_BASE } from "./constants.js";

export type Derivation = "eth-native" | "coin-118";

export class DerivationError extends Error {}

/**
 * Fixed dummy PQC entropy for address-only `unifiedAccountFromSeed`
 * calls. Only the addresses/publicKey from such a call are used; the
 * derived PQC keypair is discarded. All-zero is safe here because it is
 * never a signing input and the SDK only refuses a PQC secret equal to
 * the classical key itself (a valid secp256k1 scalar is never all-zero).
 */
const DUMMY_PQC_SECRET = new Uint8Array(32);

/** Eth-native `qor` address for a classical key, via the SDK. */
function ethNativeCosmos(classicalPrivateKey: Uint8Array): string {
  const unified = unifiedAccountFromSeed(classicalPrivateKey, {
    pqcSecret: DUMMY_PQC_SECRET,
  });
  return unified.cosmos.toLowerCase();
}

/** Coin-118 `qor` address for a classical key, via the SDK. */
async function coin118Cosmos(
  classicalPrivateKey: Uint8Array,
): Promise<string> {
  const signer = await directSignerFromPrivateKey(
    classicalPrivateKey,
    "qor",
  );
  const [{ address }] = await signer.getAccounts();
  return address.toLowerCase();
}

/**
 * Which derivation the key file's classical key uses for this address.
 * Returns null when the key matches the address under neither
 * derivation (wrong key file for this account, or an invalid classical
 * key). Pure w.r.t. the network: no fetch, no broadcast. Never throws
 * for a bad key — that case is exactly what null means.
 */
export async function detectDerivation(
  qorAddress: string,
  classicalPrivateKey: Uint8Array,
): Promise<Derivation | null> {
  const qor = qorAddress.trim().toLowerCase();
  try {
    if (ethNativeCosmos(classicalPrivateKey) === qor) {
      return "eth-native";
    }
  } catch {
    return null;
  }
  try {
    if ((await coin118Cosmos(classicalPrivateKey)) === qor) {
      return "coin-118";
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Build the unified account an `EthNativeSigner` needs from a key
 * file's material: the classical key (addresses + compressed public key
 * come from `unifiedAccountFromSeed`) and the file's REAL PQC keypair
 * (the derived PQC keypair from that call is discarded — the key file's
 * keypair was generated independently and is the one the chain has
 * registered).
 *
 * When the key file carries `pqc_secret_entropy` (gap-tooling key
 * files), the derived PQC keypair must equal the stored one; a mismatch
 * means the key file is internally inconsistent and rotation with it
 * would sign with the wrong PQC key, so this throws instead of
 * guessing.
 */
export function buildEthNativeAccount(
  classicalPrivateKey: Uint8Array,
  pqcKeypair: PqcKeypair,
  pqcSecretEntropy?: Uint8Array,
): UnifiedAccount {
  if (pqcSecretEntropy !== undefined) {
    const derived = unifiedAccountFromSeed(classicalPrivateKey, {
      pqcSecret: pqcSecretEntropy,
    });
    if (
      !Buffer.from(derived.pqc.publicKey).equals(
        Buffer.from(pqcKeypair.publicKey),
      )
    ) {
      throw new DerivationError(
        "key file's PQC public key does not match its stored pqc_secret_entropy; refusing to build the eth-native signer",
      );
    }
    return derived;
  }
  const unified = unifiedAccountFromSeed(classicalPrivateKey, {
    pqcSecret: DUMMY_PQC_SECRET,
  });
  return { ...unified, pqc: pqcKeypair };
}

/** An `EthNativeSigner` for an eth-native account, from key-file material. */
export function buildEthNativeSigner(
  classicalPrivateKey: Uint8Array,
  pqcKeypair: PqcKeypair,
  pqcSecretEntropy?: Uint8Array,
): EthNativeSigner {
  return new EthNativeSigner(
    buildEthNativeAccount(classicalPrivateKey, pqcKeypair, pqcSecretEntropy),
    { rest: REST_BASE },
  );
}

/** One-line human text for the CLI's derivation report. Pure. */
export function derivationNote(derivation: Derivation | null): string {
  switch (derivation) {
    case "eth-native":
      return "eth-native (qor == bech32 of the EVM address; recordable in the registry)";
    case "coin-118":
      return "coin-118 legacy (rotates, but stays invisible to the registry — its address is not the bech32 of its EVM address, and rotation never changes the classical key)";
    case null:
      return "unknown — the key file's classical key matches this address under neither the eth-native nor the coin-118 derivation; --execute will refuse";
  }
}
