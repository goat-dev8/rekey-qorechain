// Unit tests: pqcKeyStatus ABI decoding + address normalization.
// No network.
import { describe, expect, it } from "vitest";
import { mldsa87 } from "@qorechain/pqc";
import { decodePqcKeyStatusReturn, normalizeAddress } from "../src/chain.js";
import { PUBKEY_BYTES } from "../src/constants.js";

/** Encode a fake pqcKeyStatus return: (bool, uint8, bytes, bool). */
function encodeStatus(
  registered: boolean,
  algorithmId: number,
  pubkey: Uint8Array,
  proven: boolean,
): string {
  const head = Buffer.alloc(128);
  head.writeBigUInt64BE(registered ? 1n : 0n, 24);
  head.writeBigUInt64BE(BigInt(algorithmId), 32 + 24);
  head.writeBigUInt64BE(128n, 64 + 24);
  head.writeBigUInt64BE(proven ? 1n : 0n, 96 + 24);
  const tailLen = Buffer.alloc(32);
  tailLen.writeBigUInt64BE(BigInt(pubkey.length), 24);
  const tail = Buffer.concat([tailLen, Buffer.from(pubkey)]);
  const pad = (32 - (tail.length % 32)) % 32;
  return `0x${Buffer.concat([head, tail, Buffer.alloc(pad)]).toString("hex")}`;
}

describe("decodePqcKeyStatusReturn", () => {
  it("decodes an empty return as unregistered", () => {
    const s = decodePqcKeyStatusReturn("0x");
    expect(s.registered).toBe(false);
    expect(s.pubkey.length).toBe(0);
    expect(s.possessionProven).toBe(false);
  });

  it("decodes a legacy key (registered, proven=false) with a 2592-byte pubkey", () => {
    const kp = mldsa87.keygen(new Uint8Array(32).fill(21));
    const s = decodePqcKeyStatusReturn(encodeStatus(true, 1, kp.publicKey, false));
    expect(s.registered).toBe(true);
    expect(s.algorithmId).toBe(1);
    expect(s.pubkey.length).toBe(PUBKEY_BYTES);
    expect(Buffer.from(s.pubkey).equals(Buffer.from(kp.publicKey))).toBe(true);
    expect(s.possessionProven).toBe(false);
  });

  it("decodes a proven key", () => {
    const kp = mldsa87.keygen(new Uint8Array(32).fill(22));
    const s = decodePqcKeyStatusReturn(encodeStatus(true, 1, kp.publicKey, true));
    expect(s.possessionProven).toBe(true);
  });

  it("throws on a truncated return", () => {
    expect(() => decodePqcKeyStatusReturn("0x010203")).toThrow(/at least 128/);
  });
});

describe("normalizeAddress", () => {
  it("round-trips qor1 <-> 0x for the same account", async () => {
    const { qorToEvm } = await import("@qorechain/sdk");
    const qor = "qor19ertczyd0ytget4ajvsm6hldct96r97ta57mjy";
    const a = normalizeAddress(qor);
    expect(a.qor).toBe(qor);
    expect(a.evm).toBe(qorToEvm(qor).toLowerCase());
    const b = normalizeAddress(a.evm);
    expect(b.qor).toBe(qor);
    expect(b.evm).toBe(a.evm);
  });

  it("rejects garbage", () => {
    expect(() => normalizeAddress("not-an-address")).toThrow(/qor1/);
    expect(() => normalizeAddress("0x1234")).toThrow(/qor1/);
  });
});
