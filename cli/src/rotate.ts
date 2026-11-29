// Rotation message building for the Rekey companion CLI.
//
// The rotation is dual-signed: the OLD key and the NEW key both sign the
// domain-separated bytes
//   qorechain-pqc-rotate-v1|<chainId>|<algorithmId>|<account>|<oldHex>|<newHex>
// (utf8), and the resulting MsgRotatePQCKey is then broadcast as a hybrid
// transaction signed (classically + PQ) by the OLD key.
//
// Helpers verified against the installed packages (do not assume names):
// - @qorechain/sdk 0.14.0 exports `rotationSignBytes(chainId, algorithmId,
//   account, oldPub, newPub): string` and
//   `rotatePqcKeyMsg({sender, oldPublicKey, newPublicKey, oldSignature,
//   newSignature}): EncodeObject`.
// - @qorechain/pqc 0.2.3 exports `mldsa87.keygen(seed?)`, `.sign(secretKey,
//   message)` and `.verify(publicKey, message, signature)`.
// No fallback hand-rolled protobuf is needed: the SDK helper exists and is
// used. If the SDK ever drops it, the fallback is MsgRotatePQCKey encoded
// with the same field layout (sender, oldPublicKey, newPublicKey,
// oldSignature, newSignature) — see cli/README.md.
import { mldsa87 } from "@qorechain/pqc";
import type { EncodeObject } from "@cosmjs/proto-signing";
import {
  canonicalAccount,
  rotatePqcKeyMsg,
  rotationSignBytes,
} from "@qorechain/sdk";
import {
  CHAIN_ID,
  ML_DSA_87_ALGORITHM_ID,
  PUBKEY_BYTES,
  SIGNATURE_BYTES,
} from "./constants.js";
import { validateKeyMaterial } from "./keys.js";

export class RotateError extends Error {}

/** The domain-separated rotation bytes, as a string. Pure; unit-tested. */
export function buildRotationMessage(
  account: string,
  oldPub: Uint8Array,
  newPub: Uint8Array,
): string {
  return rotationSignBytes(
    CHAIN_ID,
    ML_DSA_87_ALGORITHM_ID,
    canonicalAccount(account),
    oldPub,
    newPub,
  );
}

/**
 * Dual-sign the rotation bytes with the old and new secret keys.
 * Returns both signatures; each must be 4627 bytes or the build refuses.
 */
export function dualSignRotation(
  account: string,
  oldPub: Uint8Array,
  newPub: Uint8Array,
  oldSecret: Uint8Array,
  newSecret: Uint8Array,
): { message: string; oldSignature: Uint8Array; newSignature: Uint8Array } {
  if (Buffer.from(oldPub).equals(Buffer.from(newPub))) {
    throw new RotateError("new public key must differ from the old public key");
  }
  validateKeyMaterial(oldPub, oldSecret);
  validateKeyMaterial(newPub, newSecret);
  const message = buildRotationMessage(account, oldPub, newPub);
  const bytes = new TextEncoder().encode(message);
  const oldSignature = mldsa87.sign(oldSecret, bytes);
  const newSignature = mldsa87.sign(newSecret, bytes);
  if (oldSignature.length !== SIGNATURE_BYTES) {
    throw new RotateError(
      `old rotation signature must be ${SIGNATURE_BYTES} bytes, got ${oldSignature.length}`,
    );
  }
  if (newSignature.length !== SIGNATURE_BYTES) {
    throw new RotateError(
      `new rotation signature must be ${SIGNATURE_BYTES} bytes, got ${newSignature.length}`,
    );
  }
  return { message, oldSignature, newSignature };
}

/** Verify both rotation signatures locally before anything is broadcast. */
export function verifyDualSignatures(
  account: string,
  oldPub: Uint8Array,
  newPub: Uint8Array,
  oldSignature: Uint8Array,
  newSignature: Uint8Array,
): boolean {
  const message = buildRotationMessage(account, oldPub, newPub);
  const bytes = new TextEncoder().encode(message);
  return (
    mldsa87.verify(oldPub, bytes, oldSignature) &&
    mldsa87.verify(newPub, bytes, newSignature)
  );
}

/**
 * Build the MsgRotatePQCKey encode object ({ typeUrl, value }).
 * Throws unless both signatures verify locally first.
 */
export function buildRotateMessage(
  account: string,
  oldPub: Uint8Array,
  newPub: Uint8Array,
  oldSignature: Uint8Array,
  newSignature: Uint8Array,
): EncodeObject {
  if (oldPub.length !== PUBKEY_BYTES || newPub.length !== PUBKEY_BYTES) {
    throw new RotateError(
      `rotation public keys must be ${PUBKEY_BYTES} bytes`,
    );
  }
  if (
    oldSignature.length !== SIGNATURE_BYTES ||
    newSignature.length !== SIGNATURE_BYTES
  ) {
    throw new RotateError(
      `rotation signatures must be ${SIGNATURE_BYTES} bytes`,
    );
  }
  if (!verifyDualSignatures(account, oldPub, newPub, oldSignature, newSignature)) {
    throw new RotateError("rotation signatures do not verify locally; refusing to build");
  }
  return rotatePqcKeyMsg({
    sender: canonicalAccount(account),
    oldPublicKey: oldPub,
    newPublicKey: newPub,
    oldSignature,
    newSignature,
  });
}
