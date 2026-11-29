// Redeploy RekeyRegistry from the CURRENT source (testnet only).
//
// Why: the deployed registry 0x0501e1b9c7c28525f759ce6568bdbf1d42ba3345
// (1,716 bytes) predates the signed-record work — it has NO
// recordWithSignature / recordData / verifyRecord (selector 0x50479de1
// absent from its bytecode). The current source builds to 3,947 bytes.
// This script deploys the current source fresh, verifies the deployed
// bytecode is byte-identical to the fresh forge build, then runs live
// probes: record(legacy) reverts + counter stays 0, record(proven)
// succeeds + counter 0 -> 1, verifyRecord(false on bad sig),
// recordWithSignature(bad sig) reverts.
//
// Usage: node scripts/redeploy-registry.mjs
// State: /tmp/rekey-redeploy-state.json
import { readFileSync, writeFileSync } from "node:fs";

const EVM_RPC = "https://evm-testnet.qore.host";
const EXPLORER = "https://explore.qore.network/tx/";
const ENV_FILE =
  process.env.REKEY_ENV_FILE ?? `${process.env.HOME}/workspace/user/files/env.txt`;
const STATE_PATH = "/tmp/rekey-redeploy-state.json";
const OLD_REGISTRY = "0x0501e1b9c7c28525f759ce6568bdbf1d42ba3345";
const PROVEN_QOR = "qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu";

const sdk = await import("@qorechain/sdk");
const { createPublicClient, createWalletClient, http, parseAbi, encodeFunctionData } = await import("viem");
const { privateKeyToAccount } = await import("viem/accounts");

const env = readFileSync(ENV_FILE, "utf8");
const mnemonic = env.split("\n").find((l) => l.startsWith("seed="))?.slice(5).trim();
if (!mnemonic) throw new Error("no seed= line in env file");
const unified = await sdk.deriveUnifiedAccount(mnemonic);
const account = privateKeyToAccount(unified.privateKey);
const LEGACY_EVM = account.address;
const PROVEN_EVM = sdk.qorToEvm(PROVEN_QOR);
console.log(`deployer: ${LEGACY_EVM}`);
console.log(`proven account evm: ${PROVEN_EVM} (${PROVEN_QOR})`);

const chain = {
  id: 9800,
  name: "qorechain-diana",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [EVM_RPC] } },
};
const publicClient = createPublicClient({ chain, transport: http(EVM_RPC) });
const walletClient = createWalletClient({ account, chain, transport: http(EVM_RPC) });
const gasPrice = await publicClient.getGasPrice();

function loadArtifact(name) {
  const j = JSON.parse(
    readFileSync(`../contracts/out/${name}.sol/${name}.json`, "utf8"),
  );
  return { abi: j.abi, bytecode: j.bytecode.object, deployedBytecode: j.deployedBytecode.object };
}

const registryAbi = parseAbi([
  "function record(address account)",
  "function recordWithSignature(address account, bytes32 newKeyHash, bytes signature)",
  "function recordData(address account, bytes32 newKeyHash) view returns (bytes)",
  "function verifyRecord(address account, bytes32 newKeyHash, bytes signature) view returns (bool)",
  "function upgradeCount() view returns (uint256)",
  "function upgraded(address) view returns (bool)",
  "function pubkeyHash(address) view returns (bytes32)",
  "function statusOf(address) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)",
]);

// --- 0. confirm the old registry really lacks the signed path -----------
const oldCode = await publicClient.getCode({ address: OLD_REGISTRY });
console.log(`old registry code: ${(oldCode.length - 2) / 2} bytes; selector 50479de1 present: ${oldCode.toLowerCase().includes("50479de1")}`);
if (oldCode.toLowerCase().includes("50479de1")) {
  throw new Error("old registry unexpectedly HAS the selector — redeploy not needed?");
}

// --- 1. deploy fresh ------------------------------------------------------
const { abi, bytecode, deployedBytecode } = loadArtifact("RekeyRegistry");
console.log(`fresh build: deployed bytecode ${(deployedBytecode.length - 2) / 2} bytes`);
const gas = await publicClient.estimateGas({ account: account.address, data: bytecode });
const limit = (gas * 120n) / 100n;
console.log(`deploy gas estimate ${gas}, limit ${limit}`);
const hash = await walletClient.deployContract({ abi, bytecode, account, gas: limit, gasPrice, type: "legacy" });
console.log(`deploy tx: ${hash} (${EXPLORER}${hash})`);
const receipt = await publicClient.waitForTransactionReceipt({ hash });
if (receipt.status !== "success" || !receipt.contractAddress) {
  throw new Error(`deploy failed: status=${receipt.status}`);
}
const ADDRESS = receipt.contractAddress;
console.log(`RekeyRegistry v2 deployed at ${ADDRESS} block=${receipt.blockNumber} gasUsed=${receipt.gasUsed}`);

// --- 2. byte-exact verification ------------------------------------------
const liveCode = await publicClient.getCode({ address: ADDRESS });
const match = liveCode.toLowerCase() === deployedBytecode.toLowerCase();
console.log(`live code ${(liveCode.length - 2) / 2} bytes; byte-identical to fresh build: ${match}`);
if (!match) throw new Error("deployed bytecode does NOT match fresh build — FAIL");

// --- 3. live probes --------------------------------------------------------
async function sendTx(label, functionName, args) {
  const data = encodeFunctionData({ abi: registryAbi, functionName, args });
  const estRes = await fetch(EVM_RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_estimateGas", params: [{ from: account.address, to: ADDRESS, data }] }) });
  const estJson = await estRes.json();
  let txLimit;
  if (estJson.error) {
    console.log(`${label}: eth_estimateGas reverted as expected; using fixed limit 300000`);
    txLimit = 300000n;
  } else {
    txLimit = (BigInt(estJson.result) * 150n) / 100n;
    console.log(`${label}: eth_estimateGas=${estJson.result}, limit ${txLimit}`);
  }
  const txHash = await walletClient.writeContract({ address: ADDRESS, abi: registryAbi, functionName, args, account, gas: txLimit, gasPrice, type: "legacy" });
  const r = await publicClient.waitForTransactionReceipt({ hash: txHash });
  console.log(`${label} tx: ${txHash} (${EXPLORER}${txHash}) status=${r.status} block=${r.blockNumber} gasUsed=${r.gasUsed} (limit ${txLimit})`);
  if (r.gasUsed >= txLimit) throw new Error(`${label}: gasUsed == limit, likely OUT OF GAS`);
  return { txHash, status: r.status, gasUsed: r.gasUsed.toString(), blockNumber: r.blockNumber.toString() };
}

const count0 = await publicClient.readContract({ address: ADDRESS, abi: registryAbi, functionName: "upgradeCount" });
console.log(`upgradeCount at deploy: ${count0} (must be 0)`);
if (count0 !== 0n) throw new Error("fresh registry counter is not 0 — FAIL");

// (a) record(legacy) must revert, counter stays 0
let legacyReverted = false;
try {
  await publicClient.readContract({ address: ADDRESS, abi: registryAbi, functionName: "record", args: [LEGACY_EVM] });
  console.log("record(legacy) eth_call: NO REVERT (unexpected)");
} catch (e) {
  legacyReverted = true;
  console.log(`record(legacy) eth_call: REVERT "${(e?.cause?.reason ?? e?.shortMessage ?? "").slice(0, 120)}"`);
}
const legacyTx = await sendTx("record(legacy)", "record", [LEGACY_EVM]);
if (legacyTx.status !== "reverted" || !legacyReverted) throw new Error("record(legacy) did NOT revert — FAIL");
const countAfterLegacy = await publicClient.readContract({ address: ADDRESS, abi: registryAbi, functionName: "upgradeCount" });
if (countAfterLegacy !== 0n) throw new Error("counter moved after legacy record — FAIL");
console.log(`upgradeCount after record(legacy): ${countAfterLegacy} (still 0)`);

// (b) proven account must read as proven right now
const st = await publicClient.readContract({ address: ADDRESS, abi: registryAbi, functionName: "statusOf", args: [PROVEN_EVM] });
const pubkeyBytes = (st[2].length - 2) / 2;
console.log(`statusOf(proven): registered=${st[0]} algo=${st[1]} pubkeyBytes=${pubkeyBytes} proven=${st[3]}`);
if (!st[0] || st[1] !== 1 || !st[3] || pubkeyBytes !== 2592) {
  throw new Error("proven account does not read as proven on chain — FAIL");
}

// (c) verifyRecord + recordWithSignature exist and gate (bad 4627-byte sig)
const { keccak256: k256 } = await import("viem");
const pubkeyHex = st[2];
const keyHash = k256(pubkeyHex);
const badSig = "0x" + "00".repeat(4627);
const preflight = await publicClient.readContract({ address: ADDRESS, abi: registryAbi, functionName: "verifyRecord", args: [PROVEN_EVM, keyHash, badSig] });
console.log(`verifyRecord(proven, correctHash, badSig) = ${preflight} (must be false)`);
if (preflight !== false) throw new Error("verifyRecord accepted a bad signature — FAIL");
const recordData = await publicClient.readContract({ address: ADDRESS, abi: registryAbi, functionName: "recordData", args: [PROVEN_EVM, keyHash] });
console.log(`recordData(proven, correctHash) = ${recordData.slice(0, 60)}... (must start rekey:record|)`);
let signedReverted = false;
try {
  await publicClient.readContract({ address: ADDRESS, abi: registryAbi, functionName: "recordWithSignature", args: [PROVEN_EVM, keyHash, badSig] });
  console.log("recordWithSignature(badSig) eth_call: NO REVERT (unexpected)");
} catch (e) {
  signedReverted = true;
  console.log(`recordWithSignature(badSig) eth_call: REVERT "${(e?.cause?.reason ?? e?.shortMessage ?? "").slice(0, 120)}"`);
}
if (!signedReverted) throw new Error("recordWithSignature(badSig) did NOT revert — FAIL");

// (d) record(proven) succeeds, counter 0 -> 1
const provenTx = await sendTx("record(proven)", "record", [PROVEN_EVM]);
if (provenTx.status !== "success") throw new Error("record(proven) tx failed — FAIL");
const count1 = await publicClient.readContract({ address: ADDRESS, abi: registryAbi, functionName: "upgradeCount" });
const upgradedProven = await publicClient.readContract({ address: ADDRESS, abi: registryAbi, functionName: "upgraded", args: [PROVEN_EVM] });
const storedHash = await publicClient.readContract({ address: ADDRESS, abi: registryAbi, functionName: "pubkeyHash", args: [PROVEN_EVM] });
console.log(`upgradeCount after record(proven): ${count1} (must be 1); upgraded=${upgradedProven}; pubkeyHash=${storedHash} (must equal ${keyHash})`);
if (count1 !== 1n || !upgradedProven || storedHash.toLowerCase() !== keyHash.toLowerCase()) {
  throw new Error("counter/hash check after record(proven) — FAIL");
}

const state = {
  oldRegistry: OLD_REGISTRY,
  registry: {
    address: ADDRESS,
    txHash: hash,
    blockNumber: receipt.blockNumber.toString(),
    gasUsed: receipt.gasUsed.toString(),
    codeBytes: (liveCode.length - 2) / 2,
    byteIdenticalToFreshBuild: true,
  },
  probes: {
    recordLegacy: { ethCallReverted: legacyReverted, tx: legacyTx, countAfter: "0" },
    verifyRecordBadSig: false,
    recordWithSignatureBadSigReverted: signedReverted,
    recordProven: { tx: provenTx, countAfter: "1", upgraded: true, pubkeyHash: storedHash },
  },
  deployer: LEGACY_EVM,
  provenQor: PROVEN_QOR,
  provenEvm: PROVEN_EVM,
};
writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + "\n");
console.log(`\nALL LIVE TESTS PASSED. State: ${STATE_PATH}`);
console.log(`RekeyRegistry v2: ${ADDRESS} deploy tx ${hash} block ${receipt.blockNumber}`);
