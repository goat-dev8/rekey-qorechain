// Gap-closure: self-submit a signed Rekey record (testnet only).
//
// Used when the record relayer cannot broadcast: the relayer key is the
// deployer key, and the deployer's EVM window is exhausted (verified
// 30 Nov 2026 ~09:10 EET: last window was Judge B's 1-tx Tillmark
// auto-window, consumed; fetchEvmWindow live=false, remaining 0). Only
// the deployer — via QoreX's own screens — can open a new deployer
// window; that is a separate browser job. Meanwhile the record itself
// is still submittable by the PROVEN ACCOUNT ITSELF:
//
//   1. Open an EVM window for the account (MsgOpenEVMWindow, hybrid,
//      scoped to the registry only: 100 blocks, 2 txs, 200,000 uqor).
//   2. Pre-flight verifyRecord via eth_call (never waste an EVM tx).
//   3. Submit recordWithSignature from the account's own classical key
//      via ethers (same 1,000,000 gas limit the relayer uses).
//
// The on-chain effect is identical to a relayer record (same function,
// same signature check, same Upgraded + RecordSigned events); only the
// submitter differs, and it is recorded honestly as self-submitted.
//
// Usage (from cli/):
//   node scripts/gap-self-record.mjs --index 6
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const REST = "https://api-testnet.qore.host";
const RPC = "https://rpc-testnet.qore.host";
const EVM_RPC = "https://evm-testnet.qore.host";
const REGISTRY = "0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd";
const CHAIN_ID = "qorechain-diana";
const UPGRADE_COUNT_SELECTOR = "0xc4128b6d"; // upgradeCount()

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const index = Number(opt("--index", "6"));
const keyDirBase =
  process.env.REKEY_GAP_KEYDIR ??
  join(process.env.HOME, "workspace/qorechain-friend/rekey-gap-keys");
const workdir = join(keyDirBase, `acct-${index}`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url) {
  const res = await fetch(url);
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
const fp = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16);

const sdk = await import("@qorechain/sdk");
const { mldsa87 } = await import("@qorechain/pqc");
const { StargateClient } = await import("@cosmjs/stargate");
const { keccak256, encodeFunctionData, decodeFunctionResult, parseAbi } = await import("viem");
const { privateKeyToAccount } = await import("viem/accounts");
const { createWalletClient, createPublicClient, http } = await import("viem");

const reportPath = join(workdir, "report.json");
const report = JSON.parse(readFileSync(reportPath, "utf8"));
const saveReport = () =>
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");

const oldKeyDoc = JSON.parse(readFileSync(join(workdir, "old-key.json"), "utf8"));
const newKeyDoc = JSON.parse(readFileSync(join(workdir, "new-key.json"), "utf8"));
const classicalHex = oldKeyDoc.classical_private_key;
const newPub = new Uint8Array(Buffer.from(newKeyDoc.pqc_public_key, "hex"));
const newSec = new Uint8Array(Buffer.from(newKeyDoc.pqc_secret_key, "hex"));
const throwaway = report.throwaway;
const evmAddress = report.throwawayEvm;
console.log(`account: ${throwaway} (${evmAddress})`);

// Compressed secp256k1 public key from the classical private key (viem's
// account gives the address; the compressed key comes from the
// uncompressed signing key — compress by y parity).
const account = privateKeyToAccount(`0x${classicalHex}`);
// viem's publicKey is the 65-byte uncompressed 0x04||x||y form; strip
// the 0x04 prefix, then compress by y parity.
const raw = account.publicKey.slice(4);
const x = raw.slice(0, 64);
const y = raw.slice(64);
const compressedPub = `0x${(parseInt(y.slice(-1), 16) % 2 === 0 ? "02" : "03")}${x}`;
const unified = {
  evm: evmAddress,
  cosmos: throwaway,
  privateKey: `0x${classicalHex}`,
  publicKey: compressedPub,
  pqc: { publicKey: newPub, secretKey: newSec },
};
console.log(`new key fingerprint: sha256…${fp(newPub)}`);

// --- 1. EVM window for the account (scoped to the registry only) ---------
if (!report.steps.windowTx) {
  const w = await sdk.fetchEvmWindow({ rest: REST, address: throwaway });
  if (!w.live) {
    const msg = sdk.openEvmWindowMsg({
      sender: throwaway,
      blocks: 100,
      maxTxs: 2,
      maxValue: 200000,
      allowedTargets: [REGISTRY],
    });
    const ethSigner = new sdk.EthNativeSigner(unified, { rest: REST });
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
      if (res.code !== 0) throw new Error(`window open failed: code ${res.code} ${res.rawLog ?? ""}`);
      console.log(`window tx: ${res.transactionHash} (https://explore.qore.network/tx/${res.transactionHash})`);
      report.steps.windowTx = res.transactionHash;
      saveReport();
    } finally {
      transport.disconnect();
    }
    await waitFor(async () => {
      const w2 = await sdk.fetchEvmWindow({ rest: REST, address: throwaway });
      return w2.live === true ? w2 : null;
    }, "window live");
  }
  const wLive = await sdk.fetchEvmWindow({ rest: REST, address: throwaway });
  console.log(`window live: blocks left ${wLive.remainingBlocks}, txs left ${wLive.remainingTxs}`);
  report.steps.windowLive = true;
  saveReport();
}

// --- 2. Build + verify the record, pre-flight on chain --------------------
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

const abi = parseAbi([
  "function verifyRecord(address account, bytes32 newKeyHash, bytes signature) view returns (bool)",
  "function upgradeCount() view returns (uint256)",
]);
async function ethCall(data) {
  const res = await fetch(EVM_RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: REGISTRY, data }, "latest"] }),
  }).then((r) => r.json());
  if (res.error) throw new Error(JSON.stringify(res.error));
  return res.result;
}
const preflight = decodeFunctionResult({
  abi, functionName: "verifyRecord",
  data: await ethCall(encodeFunctionData({
    abi, functionName: "verifyRecord",
    args: [evmAddress, newKeyHash, `0x${Buffer.from(sig).toString("hex")}`],
  })),
});
console.log("verifyRecord pre-flight:", preflight);
if (!preflight) throw new Error("verifyRecord is false on chain; refusing to submit");

// --- 3. Submit recordWithSignature from the account itself -----------------
if (!report.steps.recordTx) {
  const chain = {
    id: 9800,
    name: "qorechain-diana",
    nativeCurrency: { decimals: 18, name: "QOR", symbol: "QOR" },
    rpcUrls: { default: { http: [EVM_RPC] } },
  };
  const walletClient = createWalletClient({
    account,
    chain,
    transport: http(EVM_RPC),
  });
  const publicClient = createPublicClient({ chain, transport: http(EVM_RPC) });
  const txHash = await walletClient.writeContract({
    address: REGISTRY,
    abi: parseAbi([
      "function recordWithSignature(address account, bytes32 newKeyHash, bytes signature)",
    ]),
    functionName: "recordWithSignature",
    args: [evmAddress, newKeyHash, `0x${Buffer.from(sig).toString("hex")}`],
    // Gas limit 600,000 (not the relayer's 1,000,000): the window charges
    // limit x fee cap against the balance, and the receipt floor reports
    // 50% of the limit — prior records show 500,000 used on a 1M limit,
    // so true execution is below 500k and 600k leaves headroom. A 1M
    // limit would need 150,000 uqor of headroom the account may not hold.
    gas: 600_000n,
    // Explicit fee cap: viem's default doubles the base fee (≈255 gwei),
    // which the 200,000-uqor window refuses (needs 255,000). 150 gwei
    // caps the window charge at 150,000 uqor; the network price is 112.5.
    maxFeePerGas: 150_000_000_000n,
    maxPriorityFeePerGas: 10_000_000_000n,
  });
  console.log(`record tx submitted: ${txHash} (https://explore.qore.network/tx/${txHash})`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") throw new Error("record transaction reverted on chain");
  console.log(`record tx mined: block ${receipt.blockNumber}, gas used ${receipt.gasUsed}`);
  report.steps.recordTx = txHash;
  report.steps.recordBlock = Number(receipt.blockNumber);
  report.steps.recordGasUsed = Number(receipt.gasUsed);
  report.steps.recordText = recordText;
  report.steps.recordSelfSubmitted = true;
  saveReport();
}

const countRaw = await ethCall(
  encodeFunctionData({ abi, functionName: "upgradeCount" }),
);
const countNow = Number(decodeFunctionResult({ abi, functionName: "upgradeCount", data: countRaw }));
report.steps.upgradeCountAfter = countNow;
report.finishedAt = new Date().toISOString();
saveReport();
console.log(`\nACCOUNT ${index} RECORDED (self-submitted).`);
console.log(`record tx: ${report.steps.recordTx} block ${report.steps.recordBlock}`);
console.log(`upgradeCount(): ${countNow}`);
