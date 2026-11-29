// Unit tests: rotation message building, dual signing, size validation,
// degenerate-key refusal. No network, no secrets leave the test process.
import { describe, expect, it } from "vitest";
import { mldsa87 } from "@qorechain/pqc";
import {
  buildRotateMessage,
  buildRotationMessage,
  dualSignRotation,
  verifyDualSignatures,
} from "../src/rotate.js";
import { PUBKEY_BYTES, SIGNATURE_BYTES } from "../src/constants.js";

const ACCOUNT = "qor19ertczyd0ytget4ajvsm6hldct96r97ta57mjy";

function keypair(seedByte: number) {
  const seed = new Uint8Array(32).fill(seedByte);
  return mldsa87.keygen(seed);
}

describe("buildRotationMessage", () => {
  it("builds the exact domain-separated string", () => {
    const oldKp = keypair(1);
    const newKp = keypair(2);
    const oldHex = Buffer.from(oldKp.publicKey).toString("hex");
    const newHex = Buffer.from(newKp.publicKey).toString("hex");
    const msg = buildRotationMessage(ACCOUNT, oldKp.publicKey, newKp.publicKey);
    expect(msg).toBe(
      `qorechain-pqc-rotate-v1|qorechain-diana|1|${ACCOUNT}|${oldHex}|${newHex}`,
    );
  });

  it("accepts a 0x address and canonicalizes it to qor1", async () => {
    const { qorToEvm } = await import("@qorechain/sdk");
    const oldKp = keypair(1);
    const newKp = keypair(2);
    const msg = buildRotationMessage(
      qorToEvm(ACCOUNT),
      oldKp.publicKey,
      newKp.publicKey,
    );
    expect(msg).toContain(`|${ACCOUNT}|`);
  });
});

describe("dualSignRotation", () => {
  it("produces 4627-byte signatures that verify under both keys", () => {
    const oldKp = keypair(3);
    const newKp = keypair(4);
    const { oldSignature, newSignature } = dualSignRotation(
      ACCOUNT,
      oldKp.publicKey,
      newKp.publicKey,
      oldKp.secretKey,
      newKp.secretKey,
    );
    expect(oldSignature.length).toBe(SIGNATURE_BYTES);
    expect(newSignature.length).toBe(SIGNATURE_BYTES);
    expect(
      verifyDualSignatures(
        ACCOUNT,
        oldKp.publicKey,
        newKp.publicKey,
        oldSignature,
        newSignature,
      ),
    ).toBe(true);
  });

  it("refuses a new key equal to the old key", () => {
    const kp = keypair(5);
    expect(() =>
      dualSignRotation(ACCOUNT, kp.publicKey, kp.publicKey, kp.secretKey, kp.secretKey),
    ).toThrow(/must differ/);
  });

  it("refuses a wrong-size public key", () => {
    const oldKp = keypair(6);
    const newKp = keypair(7);
    expect(() =>
      dualSignRotation(
        ACCOUNT,
        oldKp.publicKey.subarray(0, 100),
        newKp.publicKey,
        oldKp.secretKey,
        newKp.secretKey,
      ),
    ).toThrow(/2592 bytes/);
  });

  it("refuses a degenerate (all-zero) public key", () => {
    const oldKp = keypair(8);
    const newKp = keypair(9);
    expect(() =>
      dualSignRotation(
        ACCOUNT,
        new Uint8Array(PUBKEY_BYTES),
        newKp.publicKey,
        oldKp.secretKey,
        newKp.secretKey,
      ),
    ).toThrow(/degenerate/);
  });

  it("a signature from the wrong key does not verify", () => {
    const oldKp = keypair(10);
    const newKp = keypair(11);
    const other = keypair(12);
    const { oldSignature } = dualSignRotation(
      ACCOUNT,
      oldKp.publicKey,
      newKp.publicKey,
      oldKp.secretKey,
      newKp.secretKey,
    );
    // oldSignature verified against the wrong public key must fail.
    const bytes = new TextEncoder().encode(
      buildRotationMessage(ACCOUNT, oldKp.publicKey, newKp.publicKey),
    );
    expect(mldsa87.verify(other.publicKey, bytes, oldSignature)).toBe(false);
  });
});

describe("buildRotateMessage", () => {
  it("builds a MsgRotatePQCKey encode object with the right type URL", () => {
    const oldKp = keypair(13);
    const newKp = keypair(14);
    const { oldSignature, newSignature } = dualSignRotation(
      ACCOUNT,
      oldKp.publicKey,
      newKp.publicKey,
      oldKp.secretKey,
      newKp.secretKey,
    );
    const msg = buildRotateMessage(
      ACCOUNT,
      oldKp.publicKey,
      newKp.publicKey,
      oldSignature,
      newSignature,
    );
    expect(msg.typeUrl).toBe("/qorechain.pqc.v1.MsgRotatePQCKey");
    const value = msg.value as {
      sender: string;
      oldPublicKey: Uint8Array;
      newPublicKey: Uint8Array;
    };
    expect(value.sender).toBe(ACCOUNT);
    expect(Buffer.from(value.oldPublicKey).equals(Buffer.from(oldKp.publicKey))).toBe(true);
    expect(Buffer.from(value.newPublicKey).equals(Buffer.from(newKp.publicKey))).toBe(true);
  });

  it("refuses to build when a signature does not verify", () => {
    const oldKp = keypair(15);
    const newKp = keypair(16);
    const { oldSignature } = dualSignRotation(
      ACCOUNT,
      oldKp.publicKey,
      newKp.publicKey,
      oldKp.secretKey,
      newKp.secretKey,
    );
    const bad = new Uint8Array(oldSignature);
    bad[0] ^= 0xff;
    expect(() =>
      buildRotateMessage(
        ACCOUNT,
        oldKp.publicKey,
        newKp.publicKey,
        bad,
        oldSignature,
      ),
    ).toThrow(/do not verify/);
  });
});
