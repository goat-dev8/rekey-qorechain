// Unit tests: the typed-confirmation gate and the never-print-secret rule,
// with the network stubbed. The CLI under test never sees a real secret here
// beyond random test-only key material, and stdout is asserted not to
// contain any of it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { mldsa87 } from "@qorechain/pqc";
import { runUpgrade } from "../src/upgrade.js";
import { serializeKeyFile } from "../src/keys.js";
import { writeFileSync } from "node:fs";

const ACCOUNT = "qor19ertczyd0ytget4ajvsm6hldct96r97ta57mjy";

/** Same ABI encoder as decode.test.ts. */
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

describe("typed-confirmation gate (network stubbed)", () => {
  let dir: string;
  let oldKeyPath: string;
  let newKeyPath: string;
  let oldKp: ReturnType<typeof mldsa87.keygen>;
  let classicalHex: string;
  let secretHex: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "rekey-gate-"));
    oldKeyPath = join(dir, "old-key.json");
    newKeyPath = join(dir, "new-key.json");
    oldKp = mldsa87.keygen(randomBytes(32));
    classicalHex = randomBytes(32).toString("hex");
    secretHex = Buffer.from(oldKp.secretKey).toString("hex");
    writeFileSync(
      oldKeyPath,
      serializeKeyFile({
        classicalPrivateKey: Buffer.from(classicalHex, "hex"),
        pqcSecretKey: oldKp.secretKey,
        pqcPublicKey: oldKp.publicKey,
      }),
    );
    installFetchStub(oldKp.publicKey, false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("dry-run succeeds, writes the new 0600 key file, and broadcasts nothing", async () => {
    const fetchStub = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const result = await runUpgrade({
      address: ACCOUNT,
      oldKeyFile: oldKeyPath,
      newKeyFile: newKeyPath,
      execute: false,
    });
    expect(result.dryRun).toBe(true);
    expect(result.txHash).toBeUndefined();
    expect(statSync(newKeyPath).mode & 0o777).toBe(0o600);
    // The stubbed transport was never asked to broadcast anything: no
    // eth_sendRawTransaction / broadcast RPC call happened (fetch only saw reads).
    const calls = (fetchStub as unknown as { mock: { calls: unknown[][] } }).mock.calls;
    expect(calls.map((c) => String(c[0])).join("\n")).not.toContain("broadcast");
    // The new key differs from the old key and is a valid keypair.
    const saved = JSON.parse(readFileSync(newKeyPath, "utf8")) as {
      pqc_public_key: string;
      classical_private_key: string;
    };
    expect(saved.pqc_public_key).not.toBe(
      Buffer.from(oldKp.publicKey).toString("hex"),
    );
    expect(saved.classical_private_key).toBe(classicalHex);
  });

  it("execute without confirmation refuses and writes the new key file first anyway", async () => {
    // Non-TTY stdin: the CLI must refuse rather than guess.
    const origIsTTY = process.stdin.isTTY;
    Object.defineProperty(process.stdin, "isTTY", { value: false, configurable: true });
    try {
      await expect(
        runUpgrade({
          address: ACCOUNT,
          oldKeyFile: oldKeyPath,
          newKeyFile: newKeyPath,
          execute: true,
        }),
      ).rejects.toThrow(/ROTATE/);
    } finally {
      Object.defineProperty(process.stdin, "isTTY", { value: origIsTTY, configurable: true });
    }
    // The new secret was still written to disk BEFORE the refusal, so the
    // user never loses the key that was generated.
    expect(statSync(newKeyPath).mode & 0o777).toBe(0o600);
  });

  it("execute with the wrong confirmation word refuses", async () => {
    await expect(
      runUpgrade({
        address: ACCOUNT,
        oldKeyFile: oldKeyPath,
        newKeyFile: newKeyPath,
        execute: true,
        confirm: "yes",
      }),
    ).rejects.toThrow(/was not ROTATE/);
  });

  it("refuses when the account is already proven", async () => {
    installFetchStub(oldKp.publicKey, true);
    await expect(
      runUpgrade({
        address: ACCOUNT,
        oldKeyFile: oldKeyPath,
        newKeyFile: newKeyPath,
        execute: false,
      }),
    ).rejects.toThrow(/already has possessionProven=true/);
  });

  it("refuses when the old key file does not match the registered key", async () => {
    const other = mldsa87.keygen(randomBytes(32));
    installFetchStub(other.publicKey, false);
    await expect(
      runUpgrade({
        address: ACCOUNT,
        oldKeyFile: oldKeyPath,
        newKeyFile: newKeyPath,
        execute: false,
      }),
    ).rejects.toThrow(/does not match the key registered on chain/);
  });

  it("dry-run output never contains secret material", async () => {
    const out: string[] = [];
    const origLog = console.log;
    console.log = (...a: unknown[]) => {
      out.push(a.map(String).join(" "));
    };
    try {
      const result = await runUpgrade({
        address: ACCOUNT,
        oldKeyFile: oldKeyPath,
        newKeyFile: newKeyPath,
        execute: false,
      });
      console.log(`old fp sha256…${result.oldPubkeyFingerprint}`);
      console.log(`new fp sha256…${result.newPubkeyFingerprint}`);
    } finally {
      console.log = origLog;
    }
    const joined = out.join("\n");
    expect(joined).not.toContain(secretHex);
    expect(joined).not.toContain(classicalHex);
    // Fingerprints are 16 hex chars, not key material.
    expect(joined).toMatch(/sha256…[0-9a-f]{16}/);
  });
});
