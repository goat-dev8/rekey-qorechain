// Stage 2 — prepare the eth-native deployer (testnet only).
//
// 1. Register the deployer's deterministic ML-DSA-87 PQC key (legacy
//    registration, no proof of possession — the deployer is not the test
//    subject) via a classical bootstrap tx (no hybrid extension yet).
// 2. Open an EVM authorisation window (17280 blocks, 50 txs, 1.2 QOR cap)
//    via a hybrid-signed tx, so Foundry/viem EVM transactions are admitted.
//
// The seed is read from the env file and never printed; only addresses,
// fingerprints and tx hashes are logged.
//
// Usage:
//   node scripts/stage2-funder-setup.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const REST = "https://api-testnet.qore.host";
const RPC = "https://rpc-testnet.qore.host";
const EXPLORER = "https://explore.qore.network/tx/";
const ENV_FILE =
  process.env.REKEY_ENV_FILE ?? `${process.env.HOME}/workspace/user/files/env.txt`;
const STATE_PATH = "/tmp/rekey-deploy-state.json";
const EXPECTED_EVM = "0xb9c49f02fbcfad4390a255f5647410e2e38d0d48";
const EXPECTED_QOR = "qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz";

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}
async function readAccount(qor) {
  const a = await getJson(`${REST}/cosmos/auth/v1beta1/accounts/${qor}`);
  return {
    accountNumber: BigInt(a.account.account_number),
    sequence: BigInt(a.account.sequence),
  };
}
const stringify = (v) => JSON.stringify(v, (_, x) => typeof x === "bigint" ? x.toString() : x);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const env = readFileSync(ENV_FILE, "utf8");
const mnemonic = env.split("\n").find((l) => l.startsWith("seed="))?.slice(5).trim();
if (!mnemonic) throw new Error("no seed= line in env file");

const sdk = await import("@qorechain/sdk");
const { StargateClient } = await import("@cosmjs/stargate");

const unified = await sdk.deriveUnifiedAccount(mnemonic);
console.log(`deployer evm: ${unified.evm} qor: ${unified.cosmos}`);
if (unified.evm.toLowerCase() !== EXPECTED_EVM) throw new Error("deployer EVM address mismatch");
if (unified.cosmos !== EXPECTED_QOR) throw new Error("deployer qor address mismatch");
const fp = createHash("sha256").update(unified.pqc.publicKey).digest("hex").slice(0, 16);
console.log(`deployer pqc fingerprint: sha256…${fp}`);

const state = JSON.parse(readFileSync(STATE_PATH, "utf8"));
const transport = await StargateClient.connect(RPC);
try {
  // --- 1. Register PQC key (classical bootstrap) -------------------------
  const pre = await getJson(`${REST}/qorechain/pqc/v1/account/${EXPECTED_QOR}`);
  console.log("pqc account before register:", JSON.stringify(pre));
  if (!pre.found) {
    const ecdsaPubkey = new Uint8Array(Buffer.from(unified.publicKey.replace(/^0x/, ""), "hex"));
    const msg = sdk.buildRegisterPqcKeyMsg(EXPECTED_QOR, {
      pqcKeypair: unified.pqc,
      ecdsaPubkey,
      keyType: "hybrid",
    });
    const signer = new sdk.EthNativeSigner(unified, { signMode: "classical", rest: REST });
    const { accountNumber, sequence } = await readAccount(EXPECTED_QOR);
    const res = await signer.signAndBroadcast(transport, {
      chainId: "qorechain-diana",
      accountNumber,
      sequence,
      messages: [msg],
      fee: { amount: [{ denom: "uqor", amount: "100000" }], gas: "600000" },
    });
    console.log(`register tx: ${res.transactionHash} (${EXPLORER}${res.transactionHash}) code=${res.code} gasUsed=${res.gasUsed ?? "?"} height=${res.height ?? "?"}`);
    if (res.code !== 0) throw new Error(`register failed: code ${res.code} ${res.rawLog ?? ""}`);
    state.stage2 = { registerTx: res.transactionHash, registerCode: res.code, registerGasUsed: String(res.gasUsed ?? ""), registerHeight: res.height ?? null };
    await sleep(3000);
  } else {
    console.log("PQC key already registered; skipping register tx");
    state.stage2 = { registerTx: null, note: "already registered" };
  }
  const post = await getJson(`${REST}/qorechain/pqc/v1/account/${EXPECTED_QOR}`);
  console.log("pqc account after register:", JSON.stringify(post));
  if (!post.found) throw new Error("PQC registration did not land");

  // --- 2. Open EVM window (hybrid), unless a usable one is already live --
  const winBefore = await sdk.fetchEvmWindow({ rest: REST, address: EXPECTED_QOR });
  console.log("evm window before:", stringify(winBefore));
  if (
    winBefore.found && winBefore.live &&
    BigInt(winBefore.remainingTxs ?? "0") >= 10n &&
    BigInt(winBefore.remainingValue ?? "0") >= 1000000n
  ) {
    console.log("live window already usable; skipping open-window tx");
    state.stage2.openWindowTx = state.stage2.openWindowTx ?? null;
    state.stage2.openWindowNote = `live window openedHeight=${winBefore.openedHeight} remainingTxs=${winBefore.remainingTxs} remainingValue=${winBefore.remainingValue}`;
    await sleep(1000);
    const winAfter = await sdk.fetchEvmWindow({ rest: REST, address: EXPECTED_QOR });
    console.log("evm window after:", stringify(winAfter));
    writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + "\n");
    console.log(`state written to ${STATE_PATH}`);
  } else {
  const signer = new sdk.EthNativeSigner(unified, { rest: REST });
  const { accountNumber, sequence } = await readAccount(EXPECTED_QOR);
  const winMsg = sdk.openEvmWindowMsg({
    sender: EXPECTED_QOR,
    blocks: 17280,
    maxTxs: 50,
    maxValue: "1200000",
  });
  const res = await signer.signAndBroadcast(transport, {
    chainId: "qorechain-diana",
    accountNumber,
    sequence,
    messages: [winMsg],
    fee: { amount: [{ denom: "uqor", amount: "30000" }], gas: "300000" },
  });
  console.log(`open-window tx: ${res.transactionHash} (${EXPLORER}${res.transactionHash}) code=${res.code} gasUsed=${res.gasUsed ?? "?"} height=${res.height ?? "?"}`);
  if (res.code !== 0) throw new Error(`open-window failed: code ${res.code} ${res.rawLog ?? ""}`);
  state.stage2.openWindowTx = res.transactionHash;
  state.stage2.openWindowCode = res.code;
  state.stage2.openWindowGasUsed = String(res.gasUsed ?? "");
  state.stage2.openWindowHeight = res.height ?? null;
  await sleep(3000);
  const winAfter = await sdk.fetchEvmWindow({ rest: REST, address: EXPECTED_QOR });
  console.log("evm window after:", stringify(winAfter));
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + "\n");
  console.log(`state written to ${STATE_PATH}`);
  }
} finally {
  transport.disconnect();
}
const bal = await getJson(`${REST}/cosmos/bank/v1beta1/balances/${EXPECTED_QOR}`);
console.log("funder balance after stage 2:", JSON.stringify(bal.balances));
