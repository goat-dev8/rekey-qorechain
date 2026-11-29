// Unit tests: key-file parsing, size validation, degenerate refusal,
// 0600 writes. No network. Key material here is test-only and random.
import { describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mldsa87 } from "@qorechain/pqc";
import { randomBytes } from "node:crypto";
import {
  loadKeyFile,
  parseKeyFile,
  pubkeyFingerprint,
  serializeKeyFile,
  writeKeyFile0600,
} from "../src/keys.js";

function testKeys() {
  const classicalPrivateKey = randomBytes(32);
  const kp = mldsa87.keygen(randomBytes(32));
  return {
    classicalPrivateKey,
    pqcSecretKey: kp.secretKey,
    pqcPublicKey: kp.publicKey,
  };
}

function toDoc(keys: ReturnType<typeof testKeys>) {
  return {
    version: 1,
    classical_private_key: Buffer.from(keys.classicalPrivateKey).toString("hex"),
    pqc_secret_key: Buffer.from(keys.pqcSecretKey).toString("hex"),
    pqc_public_key: Buffer.from(keys.pqcPublicKey).toString("hex"),
  };
}

describe("parseKeyFile", () => {
  it("parses a valid key file", () => {
    const keys = testKeys();
    const loaded = parseKeyFile(JSON.stringify(toDoc(keys)));
    expect(Buffer.from(loaded.pqcPublicKey).equals(Buffer.from(keys.pqcPublicKey))).toBe(true);
    expect(loaded.pqcSecretKey.length).toBe(4896);
    expect(loaded.classicalPrivateKey.length).toBe(32);
  });

  it("rejects non-JSON", () => {
    expect(() => parseKeyFile("not json")).toThrow(/not valid JSON/);
  });

  it("rejects a wrong version", () => {
    const doc = toDoc(testKeys());
    expect(() => parseKeyFile(JSON.stringify({ ...doc, version: 2 }))).toThrow(
      /version must be 1/,
    );
  });

  it("rejects a short public key", () => {
    const doc = toDoc(testKeys());
    doc.pqc_public_key = doc.pqc_public_key.slice(0, 200);
    expect(() => parseKeyFile(JSON.stringify(doc))).toThrow(/2592 bytes/);
  });

  it("rejects a short secret key", () => {
    const doc = toDoc(testKeys());
    doc.pqc_secret_key = doc.pqc_secret_key.slice(0, 100);
    expect(() => parseKeyFile(JSON.stringify(doc))).toThrow(/4896 bytes/);
  });

  it("rejects a short classical key", () => {
    const doc = toDoc(testKeys());
    doc.classical_private_key = doc.classical_private_key.slice(0, 32);
    expect(() => parseKeyFile(JSON.stringify(doc))).toThrow(/32 bytes/);
  });

  it("rejects a degenerate (all-zero) public key", () => {
    const doc = toDoc(testKeys());
    doc.pqc_public_key = "00".repeat(2592);
    expect(() => parseKeyFile(JSON.stringify(doc))).toThrow(/degenerate/);
  });

  it("rejects non-hex values", () => {
    const doc = toDoc(testKeys());
    doc.pqc_public_key = "zz".repeat(2592);
    expect(() => parseKeyFile(JSON.stringify(doc))).toThrow(/hex/);
  });
});

describe("writeKeyFile0600", () => {
  it("writes mode 0600 and round-trips through loadKeyFile", () => {
    const dir = mkdtempSync(join(tmpdir(), "rekey-test-"));
    const path = join(dir, "new-key.json");
    const keys = testKeys();
    writeKeyFile0600(path, keys);
    const mode = statSync(path).mode & 0o777;
    expect(mode).toBe(0o600);
    const loaded = loadKeyFile(path);
    expect(Buffer.from(loaded.pqcPublicKey).equals(Buffer.from(keys.pqcPublicKey))).toBe(true);
    expect(Buffer.from(loaded.pqcSecretKey).equals(Buffer.from(keys.pqcSecretKey))).toBe(true);
  });

  it("serialized output never appears in a fingerprint", () => {
    const keys = testKeys();
    const fp = pubkeyFingerprint(keys.pqcPublicKey);
    expect(fp).toHaveLength(16);
    // The fingerprint must not contain, or be contained in, secret material.
    const secretHex = Buffer.from(keys.pqcSecretKey).toString("hex");
    expect(secretHex).not.toContain(fp);
    const serialized = serializeKeyFile(keys);
    expect(serialized).toContain(Buffer.from(keys.pqcPublicKey).toString("hex"));
    expect(readFileSync).toBeDefined();
  });
});
