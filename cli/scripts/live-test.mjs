// Live end-to-end test for the Rekey companion CLI (testnet only).
//
// Creates a THROWAWAY account, funds it, registers its key WITHOUT proof
// of possession (legacy), then runs the real CLI:
//   status  -> LEGACY (possession_proven=false)
//   upgrade --execute -> rotation tx
//   status  -> PROVEN (possession_proven=true)
//
// Funding: a small bank send (default 2 QOR) from the test account whose
// mnemonic lives in a local env file (default ~/workspace/user/files/env.txt).
// The env file is read only when --fund is passed. The script NEVER prints
// the mnemonic or any secret key; the report contains only addresses,
// public-key fingerprints and tx hashes.
//
// Key files live in the workdir (default /tmp/rekey-live-<timestamp>) and
// are never committed: they are throwaway test keys.
//
// Usage:
//   node scripts/live-test.mjs [--workdir DIR] [--fund-uqor N] [--no-fund]
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, "..", "dist", "cli.js");
const REST = "https://api-testnet.qore.host";
const RPC = "https://rpc-testnet.qore.host";
const EXPLORER = "https://explore.qore.network/tx/";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const workdir = opt(
  "--workdir",
  `/tmp/rekey-live-${new Date().toISOString().replace(/[:.]/g, "-")}`,
);
const fundUqor = opt("--fund-uqor", "2000000");
const noFund = args.includes("--no-fund");
const envFile =
  process.env.REKEY_ENV_FILE ??
  `${process.env.HOME}/workspace/user/files/env.txt`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}
async function waitFor(pred, label, tries = 30, delayMs = 2000) {
  for (let i = 0; i < tries; i++) {
    try {
      const v = await pred();
      if (v) return v;
    } catch { /* retry */ }
    await sleep(delayMs);
  }
  throw new Error(`timed out waiting for: ${label}`);
}
function runCli(argv) {
  const r = spawnSync("node", [CLI, ...argv], { encoding: "utf8" });
  if (r.error) throw r.error;
  return { code: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

mkdirSync(workdir, { recursive: true });
const oldKeyPath = join(workdir, "old-key.json");
const newKeyPath = join(workdir, "new-key.json");
const reportPath = join(workdir, "live-test-report.json");
const report = { workdir, steps: {} };

const sdk = await import("@qorechain/sdk");
const { mldsa87 } = await import("@qorechain/pqc");
const { StargateClient } = await import("@cosmjs/stargate");

// --- 1. Throwaway account -------------------------------------------------
const classicalPriv = randomBytes(32);
const throwawaySigner = await sdk.directSignerFromPrivateKey(
  new Uint8Array(classicalPriv),
  "qor",
);
const [{ address: throwaway, pubkey: compressedPub }] =
  await throwawaySigner.getAccounts();
const throwawayPqc = mldsa87.keygen(randomBytes(32));
const { createHash } = await import("node:crypto");
const fp = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16);
const keyDoc = {
  version: 1,
  classical_private_key: Buffer.from(classicalPriv).toString("hex"),
  pqc_secret_key: Buffer.from(throwawayPqc.secretKey).toString("hex"),
  pqc_public_key: Buffer.from(throwawayPqc.publicKey).toString("hex"),
};
writeFileSync(oldKeyPath, JSON.stringify(keyDoc, null, 2) + "\n", { mode: 0o600 });
console.log(`throwaway account: ${throwaway}`);
console.log(`throwaway pqc fingerprint: sha256…${fp(throwawayPqc.publicKey)}`);
report.throwaway = throwaway;
report.throwawayPqcFingerprint = fp(throwawayPqc.publicKey);

// --- 2. Fund it from the test account ------------------------------------
if (!noFund) {
  const env = readFileSync(envFile, "utf8");
  const mnemonic = env.split("\n").find((l) => l.startsWith("seed="))?.slice(5).trim();
  if (!mnemonic) throw new Error("no seed= line in env file");
  const funderEvm = await sdk.deriveEvmAccount(mnemonic);
  const funder = sdk.evmToQor(funderEvm.address);
  // The funder account was created eth-native: its on-chain pubkey is the
  // ethsecp256k1 type, so it must sign through EthNativeSigner, not through
  // a plain secp256k1 direct signer (which the chain refuses with
  // "pubKey does not match signer address").
  const unified = await sdk.deriveUnifiedAccount(mnemonic);
  const ethSigner = new sdk.EthNativeSigner(unified, { rest: REST });
  const funderAcct = await getJson(`${REST}/cosmos/auth/v1beta1/accounts/${funder}`);
  const transport = await StargateClient.connect(RPC);
  try {
    const res = await ethSigner.bankSend(
      transport,
      throwaway,
      [{ denom: "uqor", amount: fundUqor }],
      {
        chainId: "qorechain-diana",
        accountNumber: BigInt(funderAcct.account.account_number),
        sequence: BigInt(funderAcct.account.sequence),
        fee: { amount: [{ denom: "uqor", amount: "30000" }], gas: "300000" },
      },
    );
    if (res.code !== 0) throw new Error(`funding tx failed: code ${res.code} ${res.rawLog ?? ""}`);
    console.log(`funding tx: ${res.transactionHash} (${EXPLORER}${res.transactionHash})`);
    report.steps.fundTx = res.transactionHash;
  } finally {
    transport.disconnect();
  }
  await waitFor(async () => {
    const b = await getJson(`${REST}/cosmos/bank/v1beta1/balances/${throwaway}`);
    const row = (b.balances ?? []).find((x) => x.denom === "uqor");
    return row && BigInt(row.amount) >= BigInt(fundUqor) ? row.amount : null;
  }, "funding to land");
  console.log(`funded: ${fundUqor} uqor`);
}

// --- 3. Register the key WITHOUT proof of possession (legacy) -------------
{
  const client = await sdk.TxClient.connect({
    rpcEndpoint: RPC,
    signer: throwawaySigner,
    registry: sdk.qorechainRegistry(),
  });
  try {
    const res = await sdk.ensurePqcRegistered(client, {
      pqcKeypair: throwawayPqc,
      ecdsaPubkey: compressedPub,
      keyType: "hybrid",
      // NOTE: no proofOfPossession is passed, so the registration is the
      // legacy v1-style one: possession_proven stays false. Passing a PoP
      // (or letting the helper sign one itself) would register it proven.
      // `force: true` is used instead of `rest`: this account is a fresh
      // throwaway known to have no key, and passing `rest` would let the
      // helper sign a proof of possession itself.
      force: true,
      fee: { amount: [{ denom: "uqor", amount: "30000" }], gas: "300000" },
    });
    if (!res.txHash) throw new Error(`registration did not broadcast: ${JSON.stringify(res)}`);
    console.log(`legacy registration tx: ${res.txHash} (${EXPLORER}${res.txHash})`);
    report.steps.registerTx = res.txHash;
  } finally {
    client.disconnect();
  }
  await waitFor(async () => {
    const s = await getJson(`${REST}/qorechain/pqc/v1/account/${throwaway}`);
    return s.found === true ? s : null;
  }, "registration to appear in REST");
}

// --- 4. CLI status before: must be LEGACY ---------------------------------
{
  const r = runCli(["status", throwaway]);
  console.log(r.out);
  if (r.code !== 0) throw new Error("status (before) failed");
  if (!r.out.includes("possession_proven: false")) {
    throw new Error("expected possession_proven=false before rotation");
  }
  if (!r.out.includes("LEGACY")) throw new Error("expected LEGACY verdict before rotation");
  report.steps.statusBefore = "LEGACY possession_proven=false";
}

// --- 5. CLI upgrade --execute ---------------------------------------------
{
  const r = runCli([
    "upgrade", throwaway,
    "--old-key", oldKeyPath,
    "--new-key-out", newKeyPath,
    "--execute", "--confirm", "ROTATE",
  ]);
  console.log(r.out);
  if (r.code !== 0) throw new Error(`upgrade failed: ${r.out}`);
  const m = r.out.match(/Tx hash: ([0-9A-Fa-f]{64})/);
  if (!m) throw new Error("no tx hash in upgrade output");
  console.log(`rotation tx: ${m[1]} (${EXPLORER}${m[1]})`);
  report.steps.rotateTx = m[1];
}

// --- 6. CLI status after: must be PROVEN -----------------------------------
await sleep(3000);
{
  const r = await waitFor(async () => {
    const out = runCli(["status", throwaway]);
    return out.out.includes("possession_proven: true") ? out : null;
  }, "possession_proven=true after rotation");
  console.log(r.out);
  report.steps.statusAfter = "PROVEN possession_proven=true";
}

report.finishedAt = new Date().toISOString();
writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
console.log(`\nLIVE TEST PASSED. Report: ${reportPath}`);
console.log(`throwaway: ${throwaway}`);
console.log(`fund tx: ${report.steps.fundTx ?? "(skipped)"}`);
console.log(`register tx: ${report.steps.registerTx}`);
console.log(`rotate tx: ${report.steps.rotateTx}`);
