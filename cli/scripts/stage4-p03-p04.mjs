// Stage 4 — P0.3 + P0.4 live probes (testnet only).
//
// P0.4: open an EVM window for the proven throwaway, confirm it is live,
// rotate the throwaway's key a second time, then confirm the window is
// closed (and that no EIP-7702 consent existed before or after).
// P0.3: broadcast a MsgExec wrapping a MsgRotatePQCKey for the throwaway
// itself; the chain's pqc-rotation-replay-guard ante limiter must refuse it.
// The exact code / raw log is recorded either way — no faked pass.
//
// No secret is ever printed; key files stay in /tmp with mode 0600.
//
// Usage:
//   node scripts/stage4-p03-p04.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";

const REST = "https://api-testnet.qore.host";
const RPC = "https://rpc-testnet.qore.host";
const EXPLORER = "https://explore.qore.network/tx/";
const STATE_PATH = "/tmp/rekey-deploy-state.json";
const KEY_DIR = "/tmp/rekey-live-2026-11-29T00-49-26-607Z";
const THROWAWAY = "qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
const fp = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16);

const sdk = await import("@qorechain/sdk");
const { mldsa87 } = await import("@qorechain/pqc");
const { StargateClient } = await import("@cosmjs/stargate");
const { buildRotateMessage, dualSignRotation } = await import("../dist/rotate.js");
const { ROTATE_FEE_UQOR, ROTATE_GAS_LIMIT } = await import("../dist/constants.js");

const state = JSON.parse(readFileSync(STATE_PATH, "utf8"));
state.stage4 = state.stage4 ?? {};

// Current keypair of the throwaway: new-key-2.json once rotation #2 has
// landed (state records it), else new-key.json (post first rotation).
const currentKeyFile = state.stage4.rotate2Tx
  ? state.stage4.rotate2NewKeyFile
  : `${KEY_DIR}/new-key.json`;
const keys = JSON.parse(readFileSync(currentKeyFile, "utf8"));
const classicalPriv = new Uint8Array(Buffer.from(keys.classical_private_key, "hex"));
const curPub = new Uint8Array(Buffer.from(keys.pqc_public_key, "hex"));
const curSec = new Uint8Array(Buffer.from(keys.pqc_secret_key, "hex"));
const status = await getJson(`${REST}/qorechain/pqc/v1/account/${THROWAWAY}`);
if (!Buffer.from(status.account.public_key ?? "", "base64").equals(Buffer.from(curPub))) {
  throw new Error("new-key.json does not match the key on chain; refusing");
}
console.log(`throwaway proven=${status.account.possession_proven} pqc fp sha256…${fp(curPub)}`);

const signer = await sdk.directSignerFromPrivateKey(classicalPriv, "qor");
const transport = await StargateClient.connect(RPC);
const broadcastHybrid = async (messages, fee, pqcKeypair) => {
  const { accountNumber, sequence } = await readAccount(THROWAWAY);
  const res = await sdk.signAndBroadcastHybrid({
    registry: sdk.qorechainRegistry(),
    signer,
    pqcKeypair,
    messages,
    fee,
    chainId: "qorechain-diana",
    accountNumber,
    sequence,
    rest: REST,
    transport,
    mode: "commit",
  });
  return res;
};
try {
  // --- P0.4a: open an EVM window for the throwaway -----------------------
  if (!state.stage4.windowOpenTx) {
    const winBefore = await sdk.fetchEvmWindow({ rest: REST, address: THROWAWAY });
    const consentBefore = await getJson(`${REST}/qorechain/pqc/v1/evm_delegation_consent/${THROWAWAY}`);
    console.log("window before:", stringify(winBefore));
    console.log("7702 consent before:", JSON.stringify(consentBefore));
    state.stage4.windowBefore = JSON.parse(stringify(winBefore));
    state.stage4.consentBefore = consentBefore;
    const res = await broadcastHybrid(
      [sdk.openEvmWindowMsg({ sender: THROWAWAY, blocks: 100, maxTxs: 5, maxValue: "100000" })],
      { amount: [{ denom: "uqor", amount: "30000" }], gas: "300000" },
      { publicKey: curPub, secretKey: curSec },
    );
    console.log(`open-window tx: ${res.transactionHash} (${EXPLORER}${res.transactionHash}) code=${res.code} gasUsed=${res.gasUsed ?? "?"} height=${res.height ?? "?"}`);
    if (res.code !== 0) throw new Error(`open-window failed: code ${res.code} ${res.rawLog ?? ""}`);
    state.stage4.windowOpenTx = res.transactionHash;
    state.stage4.windowOpenCode = res.code;
    state.stage4.windowOpenGasUsed = String(res.gasUsed ?? "");
    state.stage4.windowOpenHeight = res.height ?? null;
    await sleep(3000);
    const winLive = await sdk.fetchEvmWindow({ rest: REST, address: THROWAWAY });
    console.log("window after open:", stringify(winLive));
    if (!winLive.live) throw new Error("window did not open");
    state.stage4.windowLive = JSON.parse(stringify(winLive));
  }

  // --- P0.4b: second rotation (fresh key) --------------------------------
  if (!state.stage4.rotate2Tx) {
    const newPqc = mldsa87.keygen(randomBytes(32));
    const newKeys = {
      version: 1,
      classical_private_key: keys.classical_private_key,
      pqc_secret_key: Buffer.from(newPqc.secretKey).toString("hex"),
      pqc_public_key: Buffer.from(newPqc.publicKey).toString("hex"),
    };
    writeFileSync(`${KEY_DIR}/new-key-2.json`, JSON.stringify(newKeys, null, 2) + "\n", { mode: 0o600 });
    const { oldSignature, newSignature } = dualSignRotation(
      THROWAWAY, curPub, newPqc.publicKey, curSec, newPqc.secretKey,
    );
    const msg = buildRotateMessage(THROWAWAY, curPub, newPqc.publicKey, oldSignature, newSignature);
    const res = await broadcastHybrid(
      [msg],
      { amount: [{ denom: "uqor", amount: ROTATE_FEE_UQOR }], gas: ROTATE_GAS_LIMIT },
      { publicKey: curPub, secretKey: curSec },
    );
    console.log(`rotation #2 tx: ${res.transactionHash} (${EXPLORER}${res.transactionHash}) code=${res.code} gasUsed=${res.gasUsed ?? "?"} height=${res.height ?? "?"}`);
    if (res.code !== 0) throw new Error(`rotation #2 failed: code ${res.code} ${res.rawLog ?? ""}`);
    state.stage4.rotate2Tx = res.transactionHash;
    state.stage4.rotate2Code = res.code;
    state.stage4.rotate2GasUsed = String(res.gasUsed ?? "");
    state.stage4.rotate2Height = res.height ?? null;
    state.stage4.rotate2NewFp = fp(newPqc.publicKey);
    state.stage4.rotate2NewKeyFile = `${KEY_DIR}/new-key-2.json`;
    await sleep(3000);
    const after = await getJson(`${REST}/qorechain/pqc/v1/account/${THROWAWAY}`);
    console.log(`after rotation #2: proven=${after.account.possession_proven} fp=sha256…${fp(Buffer.from(after.account.public_key, "base64"))}`);
    if (after.account.possession_proven !== true) throw new Error("proven flipped off after rotation #2");
    state.stage4.afterRotate2 = { possessionProven: after.account.possession_proven };
  }

  // --- P0.4c: window + consent after rotation -----------------------------
  const winAfter = await sdk.fetchEvmWindow({ rest: REST, address: THROWAWAY });
  const consentAfter = await getJson(`${REST}/qorechain/pqc/v1/evm_delegation_consent/${THROWAWAY}`);
  console.log("window after rotation #2:", stringify(winAfter));
  console.log("7702 consent after rotation #2:", JSON.stringify(consentAfter));
  state.stage4.windowAfter = JSON.parse(stringify(winAfter));
  state.stage4.consentAfter = consentAfter;
  state.stage4.windowClosed = winAfter.live === false;

  // --- P0.3: MsgRotatePQCKey inside authz MsgExec -------------------------
  if (!state.stage4.authzTx) {
    // Current key is now new-key-2.json (rotation #2 landed).
    const keys2 = JSON.parse(readFileSync(`${KEY_DIR}/new-key-2.json`, "utf8"));
    const curPub2 = new Uint8Array(Buffer.from(keys2.pqc_public_key, "hex"));
    const curSec2 = new Uint8Array(Buffer.from(keys2.pqc_secret_key, "hex"));
    const fresh = mldsa87.keygen(randomBytes(32));
    const inner = sdk.rotatePqcKeyMsg({
      sender: THROWAWAY,
      oldPublicKey: curPub2,
      newPublicKey: fresh.publicKey,
      oldSignature: new Uint8Array(4627),
      newSignature: new Uint8Array(4627),
    });
    const registry = sdk.qorechainRegistry();
    const innerBytes = registry.encode(inner);
    const execMsg = {
      typeUrl: "/cosmos.authz.v1beta1.MsgExec",
      value: {
        grantee: THROWAWAY,
        msgs: [{ typeUrl: "/qorechain.pqc.v1.MsgRotatePQCKey", value: innerBytes }],
      },
    };
    let res = null;
    let refused = null;
    try {
      res = await broadcastHybrid(
        [execMsg],
        { amount: [{ denom: "uqor", amount: "30000" }], gas: "300000" },
        { publicKey: curPub2, secretKey: curSec2 },
      );
    } catch (e) {
      // EXPECTED shape of the refusal: the ante limiter rejects the tx at
      // broadcast (CheckTx), so it never lands and there is NO tx hash.
      // Record the rejection itself as the evidence.
      refused = {
        code: e?.code ?? null,
        codespace: e?.codespace ?? null,
        log: e?.log ?? String(e?.message ?? e),
      };
    }
    if (refused) {
      console.log(`authz MsgExec REFUSED at broadcast: code=${refused.code} codespace=${refused.codespace} log="${refused.log}" (no tx hash — tx never landed)`);
      state.stage4.authzTx = null;
      state.stage4.authzRefusedAtBroadcast = true;
      state.stage4.authzCode = refused.code;
      state.stage4.authzCodespace = refused.codespace;
      state.stage4.authzRawLog = String(refused.log).slice(0, 1000);
    } else {
      console.log(`authz MsgExec tx: ${res.transactionHash} (${EXPLORER}${res.transactionHash}) code=${res.code} gasUsed=${res.gasUsed ?? "?"} height=${res.height ?? "?"}`);
      console.log(`authz rawLog: ${(res.rawLog ?? "").slice(0, 600)}`);
      state.stage4.authzTx = res.transactionHash;
      state.stage4.authzCode = res.code;
      state.stage4.authzGasUsed = String(res.gasUsed ?? "");
      state.stage4.authzHeight = res.height ?? null;
      state.stage4.authzRawLog = (res.rawLog ?? "").slice(0, 1000);
    }
  }
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + "\n");
  console.log(`\nSTAGE 4 DONE. State: ${STATE_PATH}`);
} finally {
  transport.disconnect();
}
