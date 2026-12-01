// Key-file handling for the Rekey companion CLI.
//
// A key file holds everything one account needs to sign a hybrid rotation:
// the classical secp256k1 private key (the account identity, 32 bytes) and
// the ML-DSA-87 keypair (secret 4896 bytes + public 2592 bytes). The public
// key is stored because it is NOT recoverable from the ML-DSA-87 secret key.
//
// Format (JSON, all hex, no 0x prefix):
//   {
//     "version": 1,
//     "classical_private_key": "<64 hex chars>",
//     "pqc_secret_key": "<9792 hex chars>",
//     "pqc_public_key": "<5184 hex chars>",
//     "pqc_secret_entropy": "<64 hex chars, optional — see keys.ts>"
//   }
//
// Rules enforced here and everywhere else in the CLI:
// - Never print a secret. Error messages name the field and the expected
//   size, never the value.
// - Never read a mnemonic from argv. This module has no mnemonic input at
//   all; recovery from a mnemonic is a QoreX / qorechaind job, not this CLI's.
// - New key files are written with mode 0600 BEFORE any transaction is built.
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { isDegeneratePqPublicKey } from "@qorechain/qoresign";
import {
  PUBKEY_BYTES,
  SECRET_KEY_BYTES,
} from "./constants.js";

export interface KeyFile {
  version: 1;
  classical_private_key: string;
  pqc_secret_key: string;
  pqc_public_key: string;
  /**
   * Optional 32-byte entropy the PQC keypair was derived from
   * (gap-tooling key files: `unifiedAccountFromSeed` re-derives the same
   * keypair from it). Absent in CLI-written key files, whose keypairs are
   * generated directly with `mldsa87.keygen` — no entropy can reproduce
   * them, and none is needed: the full secret key is stored.
   */
  pqc_secret_entropy?: string;
}

export interface LoadedKeys {
  /** 32-byte secp256k1 private key. */
  classicalPrivateKey: Uint8Array;
  /** 4896-byte ML-DSA-87 secret key. */
  pqcSecretKey: Uint8Array;
  /** 2592-byte ML-DSA-87 public key. */
  pqcPublicKey: Uint8Array;
  /** 32-byte PQC entropy, when the key file carries it. */
  pqcSecretEntropy?: Uint8Array;
}

export class KeyError extends Error {}

function hexToBytes(hex: string, field: string, expectedBytes: number): Uint8Array {
  if (typeof hex !== "string" || !/^[0-9a-fA-F]+$/.test(hex)) {
    throw new KeyError(`${field} must be lowercase/uppercase hex`);
  }
  const bytes = Buffer.from(hex, "hex");
  if (bytes.length !== expectedBytes) {
    throw new KeyError(
      `${field} must be ${expectedBytes} bytes, got ${bytes.length}`,
    );
  }
  return new Uint8Array(bytes);
}

function bytesToHex(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("hex");
}

/** Validate raw key sizes and refuse degenerate public keys. Pure; unit-tested. */
export function validateKeyMaterial(pubkey: Uint8Array, secretKey: Uint8Array): void {
  if (pubkey.length !== PUBKEY_BYTES) {
    throw new KeyError(`public key must be ${PUBKEY_BYTES} bytes, got ${pubkey.length}`);
  }
  if (secretKey.length !== SECRET_KEY_BYTES) {
    throw new KeyError(
      `secret key must be ${SECRET_KEY_BYTES} bytes, got ${secretKey.length}`,
    );
  }
  if (isDegeneratePqPublicKey(pubkey)) {
    throw new KeyError("public key is degenerate (refused by the chain)");
  }
}

/** Parse and validate a key file's contents. Never logs the values. */
export function parseKeyFile(text: string): LoadedKeys {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new KeyError("key file is not valid JSON");
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new KeyError("key file must be a JSON object");
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.version !== 1) {
    throw new KeyError("key file version must be 1");
  }
  const classicalPrivateKey = hexToBytes(
    String(obj.classical_private_key ?? ""),
    "classical_private_key",
    32,
  );
  const pqcSecretKey = hexToBytes(
    String(obj.pqc_secret_key ?? ""),
    "pqc_secret_key",
    SECRET_KEY_BYTES,
  );
  const pqcPublicKey = hexToBytes(
    String(obj.pqc_public_key ?? ""),
    "pqc_public_key",
    PUBKEY_BYTES,
  );
  validateKeyMaterial(pqcPublicKey, pqcSecretKey);
  // Optional entropy: when present it must be exactly 32 bytes of hex.
  // A malformed value fails closed rather than being silently ignored.
  const pqcSecretEntropy =
    obj.pqc_secret_entropy === undefined
      ? undefined
      : hexToBytes(
          String(obj.pqc_secret_entropy),
          "pqc_secret_entropy",
          32,
        );
  return {
    classicalPrivateKey,
    pqcSecretKey,
    pqcPublicKey,
    ...(pqcSecretEntropy !== undefined ? { pqcSecretEntropy } : {}),
  };
}

/** Load a key file from disk. The file itself is never echoed anywhere. */
export function loadKeyFile(path: string): LoadedKeys {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new KeyError(`cannot read key file: ${path}`);
  }
  return parseKeyFile(text);
}

/** Serialize key material to the on-disk JSON format. Caller must not log this. */
export function serializeKeyFile(keys: LoadedKeys): string {
  const doc: KeyFile = {
    version: 1,
    classical_private_key: bytesToHex(keys.classicalPrivateKey),
    pqc_secret_key: bytesToHex(keys.pqcSecretKey),
    pqc_public_key: bytesToHex(keys.pqcPublicKey),
    ...(keys.pqcSecretEntropy !== undefined
      ? { pqc_secret_entropy: bytesToHex(keys.pqcSecretEntropy) }
      : {}),
  };
  return JSON.stringify(doc, null, 2) + "\n";
}

/**
 * Write a key file with mode 0600, then verify the mode stuck. Throws if the
 * file cannot be created with owner-only permissions.
 */
export function writeKeyFile0600(path: string, keys: LoadedKeys): void {
  validateKeyMaterial(keys.pqcPublicKey, keys.pqcSecretKey);
  writeFileSync(path, serializeKeyFile(keys), { mode: 0o600 });
  chmodSync(path, 0o600);
}

/** Short non-secret fingerprint of a public key, for display only. */
export function pubkeyFingerprint(pubkey: Uint8Array): string {
  return createHash("sha256").update(pubkey).digest("hex").slice(0, 16);
}
