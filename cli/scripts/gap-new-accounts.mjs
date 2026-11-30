// Gap-closure: mint NEW proven Rekey accounts and record them (testnet only).
//
// Creates fresh ETH-NATIVE throwaway accounts (random keys, no seed
// anywhere) via sdk.unifiedAccountFromSeed, funds each from the TEST
// keyring account `testkey` (qor1lx7d8…, a test wallet, NOT the deployer
// / env seed), registers the PQ key WITHOUT proof of possession (legacy)
// with the classical bootstrap, rotates it with a dual-signed
// MsgRotatePQCKey broadcast eth-native hybrid, then records it in
// RekeyRegistry via the relayer with a signed record (same flow as
// README rows 8–10: signature produced with the account's own PQ key
// over the exact bytes QoreX signArbitrary signs).
//
// WHY eth-native: the registry is keyed by EVM address, and
// `pqcKeyStatus` looks the account up by its EVM address. A coin-118
// account (directSignerFromPrivateKey / live-test.mjs as committed)
// has a qor address that is NOT the bech32 of its EVM address, so its
// key is invisible to the registry — acct-5 proved this live (registered
// + rotated + possession_proven=true on the Cosmos side, but
// statusOf(its EVM address) is empty, relayer refuses the record).
// Eth-native accounts (unifiedAccountFromSeed) have qor == bech32(EVM),
// so the registry sees them. The CLI `rekey upgrade` path is likewise
// coin-118-only; rotation here uses the SDK eth-native lane
// (EthNativeSigner, hybrid) with the CLI's pure rotate helpers.
//
// Key files live in REKEY_GAP_KEYDIR (default
// ~/workspace/qorechain-friend/rekey-gap-keys/acct-N/), mode 0600, and
// are NEVER committed. The testkey hex lives in the same dir (exported
// from the local qorechaind test keyring). Reports (addresses,
// fingerprints, tx hashes — no secrets) go to acct-N/report.json.
//
// Usage (from cli/):
//   node scripts/gap-new-accounts.mjs --index 6 [--fund-uqor 400000]
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, "..", "dist", "cli.js");
const REST = "https://api-testnet.qore.host";
const RPC = "https://rpc-testnet.qore.host";
const EVM_RPC = "https://evm-testnet.qore.host";
const EXPLORER = "https://explore.qore.network/tx/";
const REGISTRY = "0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd";
const RELAYER_RECORD_URL = "https://rekey-record-relayer.onrender.com/record";
const UPGRADE_COUNT_SELECTOR = "0xc4128b6d"; // upgradeCount()
const CHAIN_ID = "qorechain-diana";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const index = Number(opt("--index", "6"));
const fundUqor = opt("--fund-uqor", "400000");
// --funder testkey (default): the testkey test wallet.
// --funder acct5: the coin-118 acct-5 throwaway (proven, 311k uqor left);
// its key files live in its own acct dir, signer is coin-118 direct.
const funderName = opt("--funder", "testkey");
const keyDirBase =
  process.env.REKEY_GAP_KEYDIR ??
  join(process.env.HOME, "workspace/qorechain-friend/rekey-gap-keys");
const testkeyHexPath =
  process.env.REKEY_GAP_TESTKEY ?? join(keyDirBase, "testkey.hex");
const workdir = join(keyDirBase, `acct-${index}`);
mkdirSync(workdir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}
async function waitFor(pred, label, tries = 40, delayMs = 3000) {
  for (let i = 0; i < tries; i++) {
    try {
      const v = await pred();
      if (v) return v;
    } catch { /* retry */ }
    await sleep(delayMs);
  }
  throw new Error(`timed out waiting for: ${label}`);
}
async function readAccount(qor) {
  const a = await getJson(`${REST}/cosmos/auth/v1beta1/accounts/${qor}`);
  return {
    accountNumber: BigInt(a.account.account_number),
    sequence: BigInt(a.account.sequence),
  };
}
function runCli(argv) {
  const r = spawnSync("node", [CLI, ...argv], { encoding: "utf8" });
  return { code: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") };
}
const fp = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16);

const sdk = await import("@qorechain/sdk");
const { mldsa87 } = await import("@qorechain/pqc");
const { StargateClient } = await import("@cosmjs/stargate");
const { keccak256 } = await import("viem");
const { buildRotateMessage, dualSignRotation } = await import("../dist/rotate.js");
const { ROTATE_FEE_UQOR, ROTATE_GAS_LIMIT } = await import("../dist/constants.js");

const reportPath = join(workdir, "report.json");
const report = existsSync(reportPath)
  ? JSON.parse(readFileSync(reportPath, "utf8"))
  : { index, steps: {} };
const saveReport = () =>
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");

// --- 1. Throwaway account: eth-native, fresh random keys, no seed ---------
const oldKeyPath = join(workdir, "old-key.json");
const newKeyPath = join(workdir, "new-key.json");
let unified;
if (existsSync(oldKeyPath) && report.throwaway) {
  const doc = JSON.parse(readFileSync(oldKeyPath, "utf8"));
  const seed32 = new Uint8Array(Buffer.from(doc.classical_private_key, "hex"));
  // The 32-byte entropy the PQ keypair was derived from (NOT the 4896-byte
  // secret key): unifiedAccountFromSeed re-derives the SAME keypair from it.
  const pqcSecret = new Uint8Array(Buffer.from(doc.pqc_secret_entropy, "hex"));
  // Re-derive: unifiedAccountFromSeed re-derives the SAME pqc keypair
  // from (cosmos address + pqcSecret), so the resumed account matches.
  unified = sdk.unifiedAccountFromSeed(seed32, { pqcSecret });
  if (unified.cosmos !== report.throwaway) {
    throw new Error("resumed key file does not match the recorded throwaway");
  }
  console.log(`resuming throwaway: ${report.throwaway}`);
} else {
  const seed32 = randomBytes(32);
  const pqcSecret = randomBytes(32);
  unified = sdk.unifiedAccountFromSeed(seed32, { pqcSecret });
  const keyDoc = {
    version: 1,
    derivation: "eth-native unifiedAccountFromSeed (qor == bech32 of EVM)",
    classical_private_key: Buffer.from(seed32).toString("hex"),
    // 32-byte entropy the PQ keypair was derived from (for resume).
    pqc_secret_entropy: Buffer.from(pqcSecret).toString("hex"),
    pqc_secret_key: Buffer.from(unified.pqc.secretKey).toString("hex"),
    pqc_public_key: Buffer.from(unified.pqc.publicKey).toString("hex"),
  };
  writeFileSync(oldKeyPath, JSON.stringify(keyDoc, null, 2) + "\n", { mode: 0o600 });
}
const throwaway = unified.cosmos;
const evmAddress = unified.evm.toLowerCase();
report.throwaway = throwaway;
report.throwawayEvm = evmAddress;
report.throwawayPqcFingerprint = fp(unified.pqc.publicKey);
report.derivation = "eth-native";
saveReport();
console.log(`throwaway: ${throwaway} evm ${evmAddress}`);
console.log(`throwaway pqc fingerprint: sha256…${fp(unified.pqc.publicKey)}`);

// --- 2. Fund it from testkey (test wallet, NOT the deployer/seed) --------
if (!report.steps.fundTx) {
  let funderSigner;
  let funderPqc;
  let funder;
  if (funderName === "acct5") {
    const a5Old = JSON.parse(readFileSync(join(keyDirBase, "acct-5", "old-key.json"), "utf8"));
    const a5New = JSON.parse(readFileSync(join(keyDirBase, "acct-5", "new-key.json"), "utf8"));
    funderSigner = await sdk.directSignerFromPrivateKey(
      new Uint8Array(Buffer.from(a5Old.classical_private_key, "hex")),
      "qor",
    );
    funderPqc = {
      publicKey: new Uint8Array(Buffer.from(a5New.pqc_public_key, "hex")),
      secretKey: new Uint8Array(Buffer.from(a5New.pqc_secret_key, "hex")),
    };
    funder = "qor1tz79pkdnjcuecny4daan47evldcdrd44v5jzmn";
    const [{ address }] = await funderSigner.getAccounts();
    if (address !== funder) throw new Error(`acct5 funder mismatch: ${address}`);
  } else {
    const testkeyHex = readFileSync(testkeyHexPath, "utf8").trim();
    funderSigner = await sdk.directSignerFromPrivateKey(
      new Uint8Array(Buffer.from(testkeyHex, "hex")),
      "qor",
    );
    const [{ address }] = await funderSigner.getAccounts();
    funder = address;
    console.log(`funder: ${funder}`);
    // The funder has a registered PQ key, so its txs must be hybrid-signed.
    const pqcDoc = JSON.parse(readFileSync(join(keyDirBase, "testkey-pqc.json"), "utf8"));
    funderPqc = {
      publicKey: new Uint8Array(Buffer.from(pqcDoc.pqc_public_key, "hex")),
      secretKey: new Uint8Array(Buffer.from(pqcDoc.pqc_secret_key, "hex")),
    };
  }
  console.log(`funder: ${funder} (via ${funderName})`);
  const acct = await readAccount(funder);
  const transport = await StargateClient.connect(RPC);
  try {
    const broadcast = await sdk.signAndBroadcastHybrid({
      registry: sdk.qorechainRegistry(),
      signer: funderSigner,
      pqcKeypair: funderPqc,
      messages: [{
        typeUrl: "/cosmos.bank.v1beta1.MsgSend",
        value: {
          fromAddress: funder,
          toAddress: throwaway,
          amount: [{ denom: "uqor", amount: fundUqor }],
        },
      }],
      fee: { amount: [{ denom: "uqor", amount: "30000" }], gas: "300000" },
      chainId: CHAIN_ID,
      accountNumber: acct.accountNumber,
      sequence: acct.sequence,
      rest: REST,
      transport,
      mode: "commit",
    });
    if (broadcast.code !== 0) {
      throw new Error(`funding tx failed: code ${broadcast.code} ${broadcast.rawLog ?? ""}`);
    }
    console.log(`funding tx: ${broadcast.transactionHash} (${EXPLORER}${broadcast.transactionHash})`);
    report.steps.fundTx = broadcast.transactionHash;
    report.steps.fundAmountUqor = fundUqor;
    saveReport();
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
// Classical bootstrap (stage2 pattern): MsgRegisterPQCKeyV2 is exempt
// from the hybrid requirement, so the eth-native signer signs classical.
if (!report.steps.registerTx) {
  const ecdsaPubkey = new Uint8Array(
    Buffer.from(unified.publicKey.replace(/^0x/, ""), "hex"),
  );
  const msg = sdk.buildRegisterPqcKeyMsg(throwaway, {
    pqcKeypair: unified.pqc,
    ecdsaPubkey,
    keyType: "hybrid",
  });
  const ethSigner = new sdk.EthNativeSigner(unified, { signMode: "classical", rest: REST });
  const acct = await readAccount(throwaway);
  const transport = await StargateClient.connect(RPC);
  try {
    const res = await ethSigner.signAndBroadcast(transport, {
      chainId: CHAIN_ID,
      accountNumber: acct.accountNumber,
      sequence: acct.sequence,
      messages: [msg],
      fee: { amount: [{ denom: "uqor", amount: "30000" }], gas: "300000" },
    });
    if (res.code !== 0) throw new Error(`registration failed: code ${res.code} ${res.rawLog ?? ""}`);
    console.log(`legacy registration tx: ${res.transactionHash} (${EXPLORER}${res.transactionHash})`);
    report.steps.registerTx = res.transactionHash;
    saveReport();
  } finally {
    transport.disconnect();
  }
  await waitFor(async () => {
    const s = await getJson(`${REST}/qorechain/pqc/v1/account/${throwaway}`);
    return s.found === true ? s : null;
  }, "registration to appear in REST");
}

// --- 4. CLI status before: must be LEGACY ---------------------------------
{
  const r = runCli(["status", throwaway]);
  if (r.code !== 0) throw new Error(`status (before) failed: ${r.out}`);
  if (!r.out.includes("possession_proven: false")) {
    throw new Error(`expected possession_proven=false before rotation: ${r.out}`);
  }
  console.log("status before: LEGACY possession_proven=false");
  report.steps.statusBefore = "LEGACY possession_proven=false";
  saveReport();
}

// --- 5. Rotate: dual-signed MsgRotatePQCKey, eth-native hybrid ------------
if (!report.steps.rotateTx) {
  const newPqc = mldsa87.keygen(randomBytes(32));
  if (sdk.isDegeneratePqcPublicKey(newPqc.publicKey)) {
    throw new Error("generated new public key is degenerate; aborting");
  }
  const newKeys = {
    version: 1,
    derivation: "eth-native unifiedAccountFromSeed (qor == bech32 of EVM)",
    classical_private_key: Buffer.from(
      unified.privateKey.replace(/^0x/, ""), "hex",
    ).toString("hex"),
    pqc_secret_key: Buffer.from(newPqc.secretKey).toString("hex"),
    pqc_public_key: Buffer.from(newPqc.publicKey).toString("hex"),
  };
  // The new secret lands on disk (0600) BEFORE anything is broadcast.
  writeFileSync(newKeyPath, JSON.stringify(newKeys, null, 2) + "\n", { mode: 0o600 });
  const { oldSignature, newSignature } = dualSignRotation(
    throwaway,
    unified.pqc.publicKey,
    newPqc.publicKey,
    unified.pqc.secretKey,
    newPqc.secretKey,
  );
  const msg = buildRotateMessage(
    throwaway,
    unified.pqc.publicKey,
    newPqc.publicKey,
    oldSignature,
    newSignature,
  );
  console.log(`old key fingerprint: sha256…${fp(unified.pqc.publicKey)}`);
  console.log(`new key fingerprint: sha256…${fp(newPqc.publicKey)}`);
  const ethSigner = new sdk.EthNativeSigner(unified, { rest: REST });
  const acct = await readAccount(throwaway);
  const transport = await StargateClient.connect(RPC);
  try {
    const res = await ethSigner.signAndBroadcast(transport, {
      chainId: CHAIN_ID,
      accountNumber: acct.accountNumber,
      sequence: acct.sequence,
      messages: [msg],
      fee: {
        amount: [{ denom: "uqor", amount: String(ROTATE_FEE_UQOR) }],
        gas: String(ROTATE_GAS_LIMIT),
      },
    });
    if (res.code !== 0) throw new Error(`rotation failed: code ${res.code} ${res.rawLog ?? ""}`);
    console.log(`rotation tx: ${res.transactionHash} (${EXPLORER}${res.transactionHash})`);
    report.steps.rotateTx = res.transactionHash;
    saveReport();
  } finally {
    transport.disconnect();
  }
}
await waitFor(async () => {
  const s = await getJson(`${REST}/qorechain/pqc/v1/account/${throwaway}`);
  return s.account?.possession_proven === true ? s : null;
}, "possession_proven=true after rotation");
console.log("status after: PROVEN possession_proven=true");
report.steps.statusAfter = "PROVEN possession_proven=true";
saveReport();

// --- 6. Signed record via the relayer -------------------------------------
if (!report.steps.recordTx) {
  const newKeyDoc = JSON.parse(readFileSync(newKeyPath, "utf8"));
  const newPub = new Uint8Array(Buffer.from(newKeyDoc.pqc_public_key, "hex"));
  const newSec = new Uint8Array(Buffer.from(newKeyDoc.pqc_secret_key, "hex"));
  const newKeyHash = keccak256(newPub);
  const recordText = `rekey:record|${evmAddress}|${newKeyHash.toLowerCase()}`;
  const bytes = new Uint8Array(
    new TextEncoder().encode(`qorechain-msg-v1|qorechain-diana|${recordText}`),
  );
  const sig = mldsa87.sign(newSec, bytes);
  if (sig.length !== 4627) throw new Error(`signature is ${sig.length} bytes, expected 4627`);
  if (!mldsa87.verify(newPub, bytes, sig)) {
    throw new Error("local signature verification failed; refusing to submit");
  }
  console.log(`record text: ${recordText}`);
  console.log("signature verifies locally against the new proven key");
  const submission = {
    account: evmAddress,
    data: recordText,
    signature: `0x${Buffer.from(sig).toString("hex")}`,
  };
  let lastErr = null;
  let txHash = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(RELAYER_RECORD_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submission),
        signal: AbortSignal.timeout(20000),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errText = typeof body.error === "string" ? body.error : `HTTP ${res.status}`;
        // A JSON {error} body is the relayer's own verdict: never retry.
        throw Object.assign(new Error(errText), { fatal: true });
      }
      if (typeof body.txHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(body.txHash)) {
        throw new Error("relayer answered without a transaction hash");
      }
      txHash = body.txHash;
      break;
    } catch (e) {
      lastErr = e;
      if (e.fatal) break; // Relayer verdict (e.g. deployer window exhausted): do not retry.
      console.log(`relayer attempt ${attempt + 1} failed: ${e.message}; retrying…`);
      await sleep([5000, 10000, 20000][attempt] ?? 20000);
    }
  }
  if (!txHash) {
    // NON-FATAL: the account is proven; the record goes through the
    // self-submit script instead (the relayer key's EVM window is
    // exhausted — a separate browser job reopens it for the deployer).
    console.log(`RELAYER UNAVAILABLE (${lastErr?.message}); run: node scripts/gap-self-record.mjs --index ${index}`);
    report.steps.recordRelayerFailed = String(lastErr?.message ?? "relayer unreachable");
    report.steps.recordRelayerFailedAt = new Date().toISOString();
    saveReport();
  } else {
    console.log(`record tx: ${txHash} (https://explore.qore.network/tx/${txHash})`);
    report.steps.recordTx = txHash;
    report.steps.recordText = recordText;
    saveReport();
  }
}

// --- 7. Verify: upgradeCount() incremented (only if a record landed) -------
if (!report.steps.recordTx) {
  console.log(`\nACCOUNT ${index} PROVEN, NOT YET RECORDED (relayer down).`);
  console.log(`throwaway: ${throwaway} (${evmAddress})`);
  console.log(`fund tx: ${report.steps.fundTx}`);
  console.log(`register tx: ${report.steps.registerTx}`);
  console.log(`rotate tx: ${report.steps.rotateTx}`);
  console.log(`next: node scripts/gap-self-record.mjs --index ${index}`);
  process.exit(0);
}
const countRes = await fetch(EVM_RPC, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    jsonrpc: "2.0", id: 1, method: "eth_call",
    params: [{ to: REGISTRY, data: UPGRADE_COUNT_SELECTOR }, "latest"],
  }),
}).then((r) => r.json());
const countNow = parseInt(countRes.result, 16);
report.steps.upgradeCountAfter = countNow;
saveReport();
console.log(`upgradeCount() now: ${countNow}`);
const receipt = await waitFor(async () => {
  const r = await fetch(EVM_RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0", id: 1, method: "eth_getTransactionReceipt",
      params: [report.steps.recordTx],
    }),
  }).then((x) => x.json());
  return r.result && r.result.status === "0x1" ? r.result : null;
}, "record receipt");
report.steps.recordBlock = parseInt(receipt.blockNumber, 16);
report.steps.recordGasUsed = parseInt(receipt.gasUsed, 16);
saveReport();

report.finishedAt = new Date().toISOString();
saveReport();
console.log(`\nACCOUNT ${index} DONE.`);
console.log(`throwaway: ${throwaway} (${evmAddress})`);
console.log(`fund tx: ${report.steps.fundTx}`);
console.log(`register tx: ${report.steps.registerTx}`);
console.log(`rotate tx: ${report.steps.rotateTx}`);
console.log(`record tx: ${report.steps.recordTx} block ${report.steps.recordBlock}`);
console.log(`upgradeCount(): ${countNow}`);
