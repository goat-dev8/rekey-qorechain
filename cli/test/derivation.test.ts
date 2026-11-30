// Unit tests: eth-native vs coin-118 derivation detection, the
// eth-native signer construction, and the upgrade path's lane choice.
// Network stubbed wherever the CLI reads the chain; the hybrid-sign test
// is offline (EthNativeSigner.sign with an explicit sign-bytes version
// builds a TxRaw without touching the network). Key material here is
// test-only and random; nothing is broadcast.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { mldsa87 } from "@qorechain/pqc";
import {
  EthNativeSigner,
  directSignerFromPrivateKey,
  evmToQor,
  unifiedAccountFromSeed,
} from "@qorechain/sdk";
import {
  buildEthNativeAccount,
  buildEthNativeSigner,
  DerivationError,
  derivationNote,
  detectDerivation,
} from "../src/derivation.js";
import { parseKeyFile, serializeKeyFile } from "../src/keys.js";
import { buildRotateMessage, dualSignRotation } from "../src/rotate.js";
import { runUpgrade } from "../src/upgrade.js";
import { CHAIN_ID } from "../src/constants.js";

// --- Fixtures (random test-only keys, built once) --------------------------
const ethPriv = randomBytes(32);
const ethEntropy = randomBytes(32);
const ethUnified = unifiedAccountFromSeed(ethPriv, { pqcSecret: ethEntropy });
const coinPriv = randomBytes(32);
const coinSigner = await directSignerFromPrivateKey(coinPriv, "qor");
const [{ address: COIN_ADDRESS }] = await coinSigner.getAccounts();
const UNRELATED = "qor19ertczyd0ytget4ajvsm6hldct96r97ta57mjy";

/** Same ABI encoder as decode.test.ts / upgrade-gate.test.ts. */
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

function installFetchStub(pubkey: Uint8Array, proven: boolean) {
  const ethCallResult = encodeStatus(true, 1, pubkey, proven);
  const stub = vi.fn(async (url: string | URL, init?: { method?: string; body?: string }) => {
    const u = String(url);
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    const json = (data: unknown) =>
      new Response(JSON.stringify(data), { status: 200 });
    if (u.includes("evm-testnet")) {
      if (body?.method === "eth_blockNumber") return json({ result: "0x100" });
      if (body?.method === "eth_call") return json({ result: ethCallResult });
    }
    if (u.includes("/blocks/latest")) {
      return json({ block: { header: { height: "10890000" } } });
    }
    if (u.includes("/qorechain/pqc/v1/account/")) {
      return json({
        found: true,
        account: {
          possession_proven: proven,
          algorithm_id: 1,
          algorithm_name: "dilithium5",
          key_type: "hybrid",
          classical_key_source: "stored",
          created_at_height: "10888547",
          migration_public_key: null,
          public_key: Buffer.from(pubkey).toString("base64"),
        },
      });
    }
    if (u.includes("/grants/granter/")) return json({ grants: [] });
    if (u.includes("/evm_window/")) return json({ found: false, live: false });
    if (u.includes("/evm_delegation_consent/")) return json({ found: false, live: false });
    if (u.includes("/bank/v1beta1/balances/")) {
      return json({ balances: [{ denom: "uqor", amount: "1000000" }] });
    }
    throw new Error(`unexpected fetch: ${u}`);
  });
  vi.stubGlobal("fetch", stub);
  return stub;
}

describe("detectDerivation", () => {
  it("recognises an eth-native account (qor == bech32 of its EVM address)", async () => {
    expect(evmToQor(ethUnified.evm)).toBe(ethUnified.cosmos);
    await expect(
      detectDerivation(ethUnified.cosmos, ethPriv),
    ).resolves.toBe("eth-native");
  });

  it("recognises a coin-118 account (direct-signer address)", async () => {
    expect(COIN_ADDRESS).not.toBe(ethUnified.cosmos);
    await expect(detectDerivation(COIN_ADDRESS, coinPriv)).resolves.toBe(
      "coin-118",
    );
  });

  it("returns null for a key that matches the address under neither derivation", async () => {
    await expect(detectDerivation(UNRELATED, ethPriv)).resolves.toBeNull();
    await expect(detectDerivation(UNRELATED, coinPriv)).resolves.toBeNull();
    // The same classical key cannot be both: its eth-native and coin-118
    // addresses differ.
    await expect(detectDerivation(COIN_ADDRESS, ethPriv)).resolves.toBeNull();
    await expect(detectDerivation(ethUnified.cosmos, coinPriv)).resolves.toBeNull();
  });
});

describe("buildEthNativeAccount", () => {
  it("uses the key file's PQC keypair when no entropy is stored", () => {
    const fresh = mldsa87.keygen(randomBytes(32));
    const built = buildEthNativeAccount(ethPriv, {
      publicKey: fresh.publicKey,
      secretKey: fresh.secretKey,
    });
    expect(built.cosmos).toBe(ethUnified.cosmos);
    expect(built.evm).toBe(ethUnified.evm);
    expect(built.publicKey).toBe(ethUnified.publicKey);
    // The stored keypair wins over whatever unifiedAccountFromSeed
    // would derive from a dummy secret.
    expect(Buffer.from(built.pqc.publicKey).equals(Buffer.from(fresh.publicKey))).toBe(true);
    expect(Buffer.from(built.pqc.secretKey).equals(Buffer.from(fresh.secretKey))).toBe(true);
  });

  it("re-derives the same PQC keypair when the true entropy is stored", () => {
    const built = buildEthNativeAccount(
      ethPriv,
      { publicKey: ethUnified.pqc.publicKey, secretKey: ethUnified.pqc.secretKey },
      ethEntropy,
    );
    expect(Buffer.from(built.pqc.publicKey).equals(Buffer.from(ethUnified.pqc.publicKey))).toBe(true);
  });

  it("refuses a key file whose entropy does not match its stored PQC key", () => {
    const otherEntropy = randomBytes(32);
    expect(() =>
      buildEthNativeAccount(
        ethPriv,
        { publicKey: ethUnified.pqc.publicKey, secretKey: ethUnified.pqc.secretKey },
        otherEntropy,
      ),
    ).toThrow(DerivationError);
    expect(() =>
      buildEthNativeAccount(
        ethPriv,
        { publicKey: ethUnified.pqc.publicKey, secretKey: ethUnified.pqc.secretKey },
        otherEntropy,
      ),
    ).toThrow(/does not match its stored pqc_secret_entropy/);
  });
});

describe("eth-native hybrid signing (offline)", () => {
  it("signs a real dual-signed rotate message into a TxRaw without network", () => {
    const fresh = mldsa87.keygen(randomBytes(32));
    const { oldSignature, newSignature } = dualSignRotation(
      ethUnified.cosmos,
      ethUnified.pqc.publicKey,
      fresh.publicKey,
      ethUnified.pqc.secretKey,
      fresh.secretKey,
    );
    const msg = buildRotateMessage(
      ethUnified.cosmos,
      ethUnified.pqc.publicKey,
      fresh.publicKey,
      oldSignature,
      newSignature,
    );
    // The key file's PQC keypair is independent of any stored entropy
    // here, so the signer is built from the stored keypair alone.
    const signer = buildEthNativeSigner(ethPriv, {
      publicKey: ethUnified.pqc.publicKey,
      secretKey: ethUnified.pqc.secretKey,
    });
    expect(signer).toBeInstanceOf(EthNativeSigner);
    expect(signer.address).toBe(ethUnified.cosmos);
    for (const version of ["v1", "v2"] as const) {
      const signed = signer.sign({
        chainId: CHAIN_ID,
        accountNumber: 1n,
        sequence: 0n,
        messages: [msg],
        fee: { amount: [{ denom: "uqor", amount: "60000" }], gas: "600000" },
        signBytesVersion: version,
      });
      expect(signed.txRawBytes.length).toBeGreaterThan(0);
    }
  });
});

describe("derivationNote", () => {
  it("names the lane and the registry consequence for each case", () => {
    expect(derivationNote("eth-native")).toMatch(/recordable in the registry/);
    expect(derivationNote("coin-118")).toMatch(/stays invisible to the registry/);
    expect(derivationNote(null)).toMatch(/--execute will refuse/);
  });
});

describe("key-file entropy field", () => {
  it("parses and round-trips pqc_secret_entropy when present", () => {
    const kp = mldsa87.keygen(randomBytes(32));
    const doc = {
      version: 1,
      classical_private_key: Buffer.from(ethPriv).toString("hex"),
      pqc_secret_key: Buffer.from(kp.secretKey).toString("hex"),
      pqc_public_key: Buffer.from(kp.publicKey).toString("hex"),
      pqc_secret_entropy: Buffer.from(ethEntropy).toString("hex"),
    };
    const loaded = parseKeyFile(JSON.stringify(doc));
    expect(loaded.pqcSecretEntropy?.length).toBe(32);
    expect(Buffer.from(loaded.pqcSecretEntropy ?? []).equals(Buffer.from(ethEntropy))).toBe(true);
    const reserialized = JSON.parse(serializeKeyFile(loaded)) as {
      pqc_secret_entropy?: string;
    };
    expect(reserialized.pqc_secret_entropy).toBe(
      Buffer.from(ethEntropy).toString("hex"),
    );
  });

  it("is absent (undefined) for plain CLI key files, and rejects a short value", () => {
    const kp = mldsa87.keygen(randomBytes(32));
    const plain = serializeKeyFile({
      classicalPrivateKey: ethPriv,
      pqcSecretKey: kp.secretKey,
      pqcPublicKey: kp.publicKey,
    });
    expect(parseKeyFile(plain).pqcSecretEntropy).toBeUndefined();
    const bad = JSON.parse(plain) as Record<string, unknown>;
    bad.pqc_secret_entropy = "00".repeat(16);
    expect(() => parseKeyFile(JSON.stringify(bad))).toThrow(/32 bytes/);
  });
});

describe("runUpgrade derivation reporting (network stubbed)", () => {
  let dir: string;
  let oldKeyPath: string;
  let newKeyPath: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "rekey-deriv-"));
    oldKeyPath = join(dir, "old-key.json");
    newKeyPath = join(dir, "new-key.json");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function writeOldKey(classicalPrivateKey: Uint8Array, kp: ReturnType<typeof mldsa87.keygen>) {
    writeFileSync(
      oldKeyPath,
      serializeKeyFile({
        classicalPrivateKey,
        pqcSecretKey: kp.secretKey,
        pqcPublicKey: kp.publicKey,
      }),
    );
  }

  it("dry-run on an eth-native account reports eth-native and keeps the classical key", async () => {
    writeOldKey(ethPriv, {
      publicKey: ethUnified.pqc.publicKey,
      secretKey: ethUnified.pqc.secretKey,
    } as ReturnType<typeof mldsa87.keygen>);
    installFetchStub(ethUnified.pqc.publicKey, false);
    const result = await runUpgrade({
      address: ethUnified.cosmos,
      oldKeyFile: oldKeyPath,
      newKeyFile: newKeyPath,
      execute: false,
    });
    expect(result.dryRun).toBe(true);
    expect(result.derivation).toBe("eth-native");
    expect(statSync(newKeyPath).mode & 0o777).toBe(0o600);
    const saved = JSON.parse(readFileSync(newKeyPath, "utf8")) as {
      classical_private_key: string;
    };
    expect(saved.classical_private_key).toBe(Buffer.from(ethPriv).toString("hex"));
  });

  it("dry-run on a coin-118 account reports coin-118", async () => {
    const kp = mldsa87.keygen(randomBytes(32));
    writeOldKey(coinPriv, kp);
    installFetchStub(kp.publicKey, false);
    const result = await runUpgrade({
      address: COIN_ADDRESS,
      oldKeyFile: oldKeyPath,
      newKeyFile: newKeyPath,
      execute: false,
    });
    expect(result.dryRun).toBe(true);
    expect(result.derivation).toBe("coin-118");
  });

  it("dry-run on a mismatched key reports unknown but still builds", async () => {
    const kp = mldsa87.keygen(randomBytes(32));
    writeOldKey(ethPriv, kp);
    installFetchStub(kp.publicKey, false);
    const result = await runUpgrade({
      address: UNRELATED,
      oldKeyFile: oldKeyPath,
      newKeyFile: newKeyPath,
      execute: false,
    });
    expect(result.dryRun).toBe(true);
    expect(result.derivation).toBeNull();
  });

  it("execute with a mismatched key refuses on derivation (new key written first, as for other execute refusals)", async () => {
    const kp = mldsa87.keygen(randomBytes(32));
    writeOldKey(ethPriv, kp);
    installFetchStub(kp.publicKey, false);
    await expect(
      runUpgrade({
        address: UNRELATED,
        oldKeyFile: oldKeyPath,
        newKeyFile: newKeyPath,
        execute: true,
        confirm: "ROTATE",
      }),
    ).rejects.toThrow(/neither the eth-native nor the coin-118 derivation/);
    expect(statSync(newKeyPath).mode & 0o777).toBe(0o600);
  });
});
