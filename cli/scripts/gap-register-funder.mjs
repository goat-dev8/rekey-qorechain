// Gap-closure prep: register a PQ key for the TEST funder `testkey`
// (qor1lx7d8…, coin-118 test wallet, 1.5 QOR parked) so it can sign at
// all — the chain refuses classical-only txs from accounts with no PQC
// key (code 8, codespace pqc, "classical fallback is disabled").
//
// The registration itself is the classical bootstrap (same as the P0
// throwaway's registration, tx B639A109…): MsgRegisterPQCKeyV2 with NO
// proof of possession, so the funder registers LEGACY
// (possession_proven=false) — it only needs to SEND, never to prove.
// The funder's fresh ML-DSA-87 keypair is generated here (random) and
// stored mode 0600 in REKEY_GAP_KEYDIR/testkey-pqc.json; it is a test
// key, never the deployer / env seed.
//
// Then a 1,000-uqor probe send to --to proves the funding path before
// the full gap run spends real amounts.
//
// Usage (from cli/):
//   node scripts/gap-register-funder.mjs --to qor1tz79pkdnjcuecny4daan47evldcdrd44v5jzmn
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
import { join } from "node:path";

const REST = "https://api-testnet.qore.host";
const RPC = "https://rpc-testnet.qore.host";
const EXPLORER = "https://explore.qore.network/tx/";
const FUNDER = "qor1lx7d8zz9dqe9gypag5ff6ku3695n78f6lrzqng";

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const toAddress = opt("--to", "");
const keyDirBase =
  process.env.REKEY_GAP_KEYDIR ??
  join(process.env.HOME, "workspace/qorechain-friend/rekey-gap-keys");
const testkeyHexPath =
  process.env.REKEY_GAP_TESTKEY ?? join(keyDirBase, "testkey.hex");
const pqcPath = join(keyDirBase, "testkey-pqc.json");
mkdirSync(keyDirBase, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url} -> HTTP ${res.status}`);
  return res.json();
}
const fp = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16);

const sdk = await import("@qorechain/sdk");
const { mldsa87 } = await import("@qorechain/pqc");
const { StargateClient } = await import("@cosmjs/stargate");

const testkeyHex = readFileSync(testkeyHexPath, "utf8").trim();
const funderSigner = await sdk.directSignerFromPrivateKey(
  new Uint8Array(Buffer.from(testkeyHex, "hex")),
  "qor",
);
const [{ address: funder, pubkey: compressedPub }] = await funderSigner.getAccounts();
if (funder !== FUNDER) throw new Error(`funder mismatch: ${funder}`);
console.log(`funder: ${funder}`);

let pqcKeypair;
if (existsSync(pqcPath)) {
  const doc = JSON.parse(readFileSync(pqcPath, "utf8"));
  pqcKeypair = {
    secretKey: new Uint8Array(Buffer.from(doc.pqc_secret_key, "hex")),
    publicKey: new Uint8Array(Buffer.from(doc.pqc_public_key, "hex")),
  };
  console.log(`reusing funder pqc key, fingerprint sha256…${fp(pqcKeypair.publicKey)}`);
} else {
  pqcKeypair = mldsa87.keygen(randomBytes(32));
  const doc = {
    version: 1,
    classical_private_key: "(held in testkey.hex; not duplicated here)",
    pqc_secret_key: Buffer.from(pqcKeypair.secretKey).toString("hex"),
    pqc_public_key: Buffer.from(pqcKeypair.publicKey).toString("hex"),
  };
  writeFileSync(pqcPath, JSON.stringify(doc, null, 2) + "\n", { mode: 0o600 });
  console.log(`generated funder pqc key, fingerprint sha256…${fp(pqcKeypair.publicKey)}`);
}

const pre = await getJson(`${REST}/qorechain/pqc/v1/account/${FUNDER}`);
console.log(`pqc account before: found=${pre.found}`);
if (!pre.found) {
  const client = await sdk.TxClient.connect({
    rpcEndpoint: RPC,
    signer: funderSigner,
    registry: sdk.qorechainRegistry(),
  });
  try {
    const res = await sdk.ensurePqcRegistered(client, {
      pqcKeypair,
      ecdsaPubkey: compressedPub,
      keyType: "hybrid",
      force: true,
      fee: { amount: [{ denom: "uqor", amount: "30000" }], gas: "300000" },
    });
    if (!res.txHash) throw new Error(`registration did not broadcast: ${JSON.stringify(res)}`);
    console.log(`funder registration tx: ${res.txHash} (${EXPLORER}${res.txHash})`);
  } finally {
    client.disconnect();
  }
  for (let i = 0; i < 40; i++) {
    const s = await getJson(`${REST}/qorechain/pqc/v1/account/${FUNDER}`);
    if (s.found === true) break;
    await sleep(3000);
    if (i === 39) throw new Error("registration never appeared in REST");
  }
}
const post = await getJson(`${REST}/qorechain/pqc/v1/account/${FUNDER}`);
console.log(
  `pqc account after: found=${post.found} algorithm=${post.account?.algorithm_id} ` +
  `possession_proven=${post.account?.possession_proven}`,
);
if (!post.found) throw new Error("funder still has no PQC key");

if (toAddress) {
  const transport = await StargateClient.connect(RPC);
  try {
    const acct = await getJson(`${REST}/cosmos/auth/v1beta1/accounts/${FUNDER}`);
    const res = await sdk.signAndBroadcastHybrid({
      registry: sdk.qorechainRegistry(),
      signer: funderSigner,
      pqcKeypair,
      messages: [{
        typeUrl: "/cosmos.bank.v1beta1.MsgSend",
        value: {
          fromAddress: FUNDER,
          toAddress,
          amount: [{ denom: "uqor", amount: "1000" }],
        },
      }],
      fee: { amount: [{ denom: "uqor", amount: "30000" }], gas: "300000" },
      chainId: "qorechain-diana",
      accountNumber: BigInt(acct.account.account_number),
      sequence: BigInt(acct.account.sequence),
      rest: REST,
      transport,
      mode: "commit",
    });
    if (res.code !== 0) throw new Error(`probe send failed: code ${res.code} ${res.rawLog ?? ""}`);
    console.log(`probe send tx: ${res.transactionHash} (${EXPLORER}${res.transactionHash})`);
  } finally {
    transport.disconnect();
  }
  const b = await getJson(`${REST}/cosmos/bank/v1beta1/balances/${toAddress}`);
  console.log(`recipient balances: ${JSON.stringify(b.balances ?? [])}`);
}
console.log("FUNDER READY");
