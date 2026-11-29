// Stage 1 — reclaim test funds for the deployer (testnet only).
//
// Sends 1,500,000 uqor from the proven throwaway account (whose rotation is
// already recorded on chain) back to the funded test account (eth-native
// deployer), so the deployer can register its PQC key, open an EVM window
// and deploy the contracts. No secret is ever printed: key files are read
// from disk and only addresses / fingerprints / tx hashes are logged.
//
// Usage:
//   node scripts/stage1-reclaim.mjs [--amount-uqor N] [--throwaway-key-dir DIR]
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const amountUqor = opt("--amount-uqor", "1500000");
const keyDir = opt(
  "--throwaway-key-dir",
  "/tmp/rekey-live-2026-11-29T00-49-26-607Z",
);
const statePath = "/tmp/rekey-deploy-state.json";

const REST = "https://api-testnet.qore.host";
const RPC = "https://rpc-testnet.qore.host";
const EXPLORER = "https://explore.qore.network/tx/";
const FUNDER = "qor1lx7d8zz9dqe9gypag5ff6ku3695n78f6lrzqng";
const THROWAWAY = "qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu";

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}

const sdk = await import("@qorechain/sdk");
const { StargateClient } = await import("@cosmjs/stargate");

// Current keypair of the throwaway = new-key.json (written by the rotation).
const keys = JSON.parse(readFileSync(`${keyDir}/new-key.json`, "utf8"));
const classicalPriv = new Uint8Array(Buffer.from(keys.classical_private_key, "hex"));
const pqcPublicKey = new Uint8Array(Buffer.from(keys.pqc_public_key, "hex"));
const pqcSecretKey = new Uint8Array(Buffer.from(keys.pqc_secret_key, "hex"));
const fp = createHash("sha256").update(pqcPublicKey).digest("hex").slice(0, 16);

// Sanity: the key on chain for the throwaway must be this one.
const status = await getJson(`${REST}/qorechain/pqc/v1/account/${THROWAWAY}`);
if (!status.found) throw new Error("throwaway has no PQC account on chain");
const onChainPub = Buffer.from(status.account.public_key ?? "", "base64");
if (!onChainPub.equals(Buffer.from(pqcPublicKey))) {
  throw new Error("new-key.json public key does not match the key on chain; refusing");
}
console.log(`throwaway ${THROWAWAY} proven=${status.account.possession_proven} pqc fp sha256…${fp}`);
const balBefore = await getJson(`${REST}/cosmos/bank/v1beta1/balances/${THROWAWAY}`);
console.log("throwaway balance before:", JSON.stringify(balBefore.balances));

const signer = await sdk.directSignerFromPrivateKey(classicalPriv, "qor");
const [{ address }] = await signer.getAccounts();
if (address !== THROWAWAY) throw new Error(`signer address mismatch: ${address}`);
const acct = await getJson(`${REST}/cosmos/auth/v1beta1/accounts/${THROWAWAY}`);
const accountNumber = BigInt(acct.account.account_number);
const sequence = BigInt(acct.account.sequence);

const msg = {
  typeUrl: "/cosmos.bank.v1beta1.MsgSend",
  value: {
    fromAddress: THROWAWAY,
    toAddress: FUNDER,
    amount: [{ denom: "uqor", amount: amountUqor }],
  },
};
const transport = await StargateClient.connect(RPC);
try {
  const res = await sdk.signAndBroadcastHybrid({
    registry: sdk.qorechainRegistry(),
    signer,
    pqcKeypair: { publicKey: pqcPublicKey, secretKey: pqcSecretKey },
    messages: [msg],
    fee: { amount: [{ denom: "uqor", amount: "30000" }], gas: "300000" },
    chainId: "qorechain-diana",
    accountNumber,
    sequence,
    rest: REST,
    transport,
    mode: "commit",
  });
  console.log(`reclaim tx: ${res.transactionHash} (${EXPLORER}${res.transactionHash}) code=${res.code} gasUsed=${res.gasUsed ?? "?"} height=${res.height ?? "?"}`);
  if (res.code !== 0) throw new Error(`reclaim failed: code ${res.code} ${res.rawLog ?? ""}`);
  const state = { stage1: { txHash: res.transactionHash, amountUqor, from: THROWAWAY, to: FUNDER, code: res.code, gasUsed: String(res.gasUsed ?? ""), height: res.height ?? null } };
  writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
  console.log(`state written to ${statePath}`);
} finally {
  transport.disconnect();
}
const balAfter = await getJson(`${REST}/cosmos/bank/v1beta1/balances/${FUNDER}`);
console.log("funder balance after:", JSON.stringify(balAfter.balances));
