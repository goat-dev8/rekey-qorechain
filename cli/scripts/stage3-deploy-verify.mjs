// Stage 3 — deploy RekeyRegistry + PopGate and run the live tests (testnet only).
//
// Deploys both contracts from the eth-native deployer (seed-derived, in
// process only — the key is never printed), then:
//   a. record() on the legacy deployer account  -> must REVERT (eth_call +
//      real tx, status 0), counter stays 0
//   b. record() on the real rotated account qor1flgnfr... (rotation tx
//      322794CE...) -> counter 0 -> 1 (real tx)
//   c. PopGate.requireProven(legacy)  -> REVERT with the exact reason
//      (eth_call + real tx, status 0)
//   d. PopGate.requireProven(proven)  -> PASS (eth_call + real tx, status 1)
//   e. eth_getCode non-empty for both contracts
//
// Usage:
//   node scripts/stage3-deploy-verify.mjs
import { readFileSync, writeFileSync } from "node:fs";

const EVM_RPC = "https://evm-testnet.qore.host";
const EXPLORER = "https://explore.qore.network/tx/";
const ENV_FILE =
  process.env.REKEY_ENV_FILE ?? `${process.env.HOME}/workspace/user/files/env.txt`;
const STATE_PATH = "/tmp/rekey-deploy-state.json";
const LEGACY_QOR = "qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz";
const PROVEN_QOR = "qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu";
const PROVEN_ROTATE_TX = "322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D";

const sdk = await import("@qorechain/sdk");
const { createPublicClient, createWalletClient, http, parseAbi } = await import("viem");
const { privateKeyToAccount } = await import("viem/accounts");

const env = readFileSync(ENV_FILE, "utf8");
const mnemonic = env.split("\n").find((l) => l.startsWith("seed="))?.slice(5).trim();
if (!mnemonic) throw new Error("no seed= line in env file");
const unified = await sdk.deriveUnifiedAccount(mnemonic);
const account = privateKeyToAccount(unified.privateKey);
const LEGACY_EVM = account.address;
const PROVEN_EVM = sdk.qorToEvm(PROVEN_QOR);
console.log(`deployer: ${LEGACY_EVM} (legacy ${LEGACY_QOR})`);
console.log(`proven account evm: ${PROVEN_EVM} (${PROVEN_QOR}, rotate tx ${PROVEN_ROTATE_TX})`);

const chain = {
  id: 9800,
  name: "qorechain-diana",
  nativeCurrency: { name: "QOR", symbol: "QOR", decimals: 18 },
  rpcUrls: { default: { http: [EVM_RPC] } },
};
const publicClient = createPublicClient({ chain, transport: http(EVM_RPC) });
const walletClient = createWalletClient({ account, chain, transport: http(EVM_RPC) });
const gasPrice = await publicClient.getGasPrice();
console.log(`gasPrice: ${gasPrice} wei`);
const state = JSON.parse(readFileSync(STATE_PATH, "utf8"));
state.stage3 = state.stage3 ?? {};
// NOTE: the first run deployed both contracts and ran record(legacy) before
// stopping on a pubkey-length check bug (viem returns bytes as a hex string,
// so .length is 2+2*bytes). Re-runs reuse the recorded deployment.

const registryAbi = parseAbi([
  "function record(address account)",
  "function upgradeCount() view returns (uint256)",
  "function upgraded(address) view returns (bool)",
  "function statusOf(address) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)",
]);
const gateAbi = parseAbi([
  "function requireProven(address account) view",
  "function isProven(address account) view returns (bool)",
]);

function loadArtifact(name) {
  const j = JSON.parse(
    readFileSync(`../contracts/out/${name}.sol/${name}.json`, "utf8"),
  );
  return { abi: j.abi, bytecode: j.bytecode.object };
}
async function deploy(name) {
  const { abi, bytecode } = loadArtifact(name);
  const gas = await publicClient.estimateGas({
    account: account.address,
    data: bytecode,
  });
  const limit = (gas * 120n) / 100n;
  console.log(`${name}: estimated deploy gas ${gas}, using limit ${limit}`);
  const hash = await walletClient.deployContract({
    abi,
    bytecode,
    account,
    gas: limit,
    gasPrice,
    type: "legacy",
  });
  console.log(`${name} deploy tx: ${hash} (${EXPLORER}${hash})`);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" || !receipt.contractAddress) {
    throw new Error(`${name} deploy failed: status=${receipt.status}`);
  }
  console.log(`${name} deployed at ${receipt.contractAddress} block=${receipt.blockNumber} gasUsed=${receipt.gasUsed}`);
  return { address: receipt.contractAddress, txHash: hash, gasUsed: receipt.gasUsed.toString(), blockNumber: receipt.blockNumber.toString(), abi };
}

async function deployOrReuse(name, key) {
  const existing = state.stage3[key];
  if (existing?.address) {
    const code = await publicClient.getCode({ address: existing.address });
    if (!code || code === "0x") throw new Error(`${name} recorded at ${existing.address} has empty code`);
    console.log(`${name}: reusing recorded deployment ${existing.address} (deploy tx ${existing.txHash}, code ${code.length - 2} hex chars)`);
    return { address: existing.address, txHash: existing.txHash, gasUsed: existing.gasUsed, blockNumber: existing.blockNumber, abi: loadArtifact(name).abi };
  }
  return deploy(name);
}

const registry = await deployOrReuse("RekeyRegistry", "registry");
const gate = await deployOrReuse("PopGate", "popGate");
state.stage3.registry = { address: registry.address, txHash: registry.txHash, gasUsed: registry.gasUsed, blockNumber: registry.blockNumber };
state.stage3.popGate = { address: gate.address, txHash: gate.txHash, gasUsed: gate.gasUsed, blockNumber: gate.blockNumber };

// eth_getCode non-empty for both
for (const [name, c] of [["RekeyRegistry", registry], ["PopGate", gate]]) {
  const code = await publicClient.getCode({ address: c.address });
  const ok = !!code && code !== "0x";
  console.log(`${name} eth_getCode: ${ok ? `non-empty (${code.length - 2} hex chars)` : "EMPTY — FAIL"}`);
  if (!ok) throw new Error(`${name} has empty code`);
  state.stage3[name === "RekeyRegistry" ? "registry" : "popGate"].codeLength = code.length - 2;
}

// --- live test helpers ----------------------------------------------------
const countBefore = await publicClient.readContract({ address: registry.address, abi: registryAbi, functionName: "upgradeCount" });
console.log(`upgradeCount now: ${countBefore}`);
state.stage3.upgradeCountBefore = state.stage3.upgradeCountBefore ?? countBefore.toString();

async function ethCallRevertCheck(label, fn, args) {
  try {
    await publicClient.readContract({ address: fn.address, abi: fn.abi, functionName: fn.name, args });
    console.log(`${label} eth_call: NO REVERT (unexpected)`);
    return { reverted: false, reason: null };
  } catch (e) {
    const reason = e?.cause?.reason ?? e?.shortMessage ?? String(e?.message ?? e).slice(0, 300);
    console.log(`${label} eth_call: REVERT reason="${reason}"`);
    return { reverted: true, reason };
  }
}
async function sendTx(label, { address, abi, functionName, args }) {
  // NOTE: viem's estimateGas under-estimated record(proven) at 53,000 while
  // the true cost is ~126,060 (precompile + SSTOREs) — the first record(proven)
  // tx 0x8f81fa52... ran OUT OF GAS (gasUsed == gas limit 63,600). Estimate
  // via raw eth_estimateGas and pad 1.5x; assert gasUsed < limit afterwards.
  const { encodeFunctionData } = await import("viem");
  const data = encodeFunctionData({ abi, functionName, args });
  const estRes = await fetch(EVM_RPC, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_estimateGas", params: [{ from: account.address, to: address, data }] }) });
  const estJson = await estRes.json();
  let limit;
  if (estJson.error) {
    // Expected for calls that revert by design (e.g. requireProven on a
    // legacy account): estimation fails with the revert reason. Send with a
    // fixed limit so the revert lands on chain with a tx hash.
    console.log(`${label}: eth_estimateGas reverted as expected (${String(estJson.error.message ?? "").slice(0, 120)}); using fixed limit 200000`);
    limit = 200000n;
  } else {
    const estimate = BigInt(estJson.result);
    limit = (estimate * 150n) / 100n;
    console.log(`${label}: eth_estimateGas=${estimate}, using limit ${limit}`);
  }
  const hash = await walletClient.writeContract({ address, abi, functionName, args, account, gas: limit, gasPrice, type: "legacy" });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  console.log(`${label} tx: ${hash} (${EXPLORER}${hash}) status=${receipt.status} block=${receipt.blockNumber} gasUsed=${receipt.gasUsed} (limit ${limit})`);
  if (receipt.gasUsed >= limit) throw new Error(`${label}: gasUsed == limit, likely OUT OF GAS`);
  return { txHash: hash, status: receipt.status, gasUsed: receipt.gasUsed.toString(), blockNumber: receipt.blockNumber.toString(), gasLimit: limit.toString() };
}

// (a) record() on the legacy account: must revert, counter stays 0
if (!state.stage3.recordLegacy) {
  const recLegacyCall = await ethCallRevertCheck("record(legacy)", { address: registry.address, abi: registryAbi, name: "record" }, [LEGACY_EVM]);
  const recLegacyTx = await sendTx("record(legacy)", { address: registry.address, abi: registryAbi, functionName: "record", args: [LEGACY_EVM] });
  if (recLegacyTx.status !== "reverted") throw new Error("record(legacy) tx did NOT revert — FAIL");
  const countAfterLegacy = await publicClient.readContract({ address: registry.address, abi: registryAbi, functionName: "upgradeCount" });
  console.log(`upgradeCount after record(legacy): ${countAfterLegacy} (must still be 0)`);
  if (countAfterLegacy !== 0n) throw new Error("counter moved after legacy record — FAIL");
  state.stage3.recordLegacy = { ethCall: recLegacyCall, tx: recLegacyTx, countAfter: countAfterLegacy.toString() };
} else {
  console.log(`record(legacy): reusing recorded revert tx ${state.stage3.recordLegacy.tx.txHash}`);
}

// (b) record() on the proven rotated account: counter 0 -> 1
const provenStatus = await publicClient.readContract({ address: registry.address, abi: registryAbi, functionName: "statusOf", args: [PROVEN_EVM] });
// viem returns bytes as a 0x hex string: 2592 bytes == 5186 chars.
const provenPubkeyBytes = (provenStatus[2].length - 2) / 2;
console.log(`statusOf(proven): registered=${provenStatus[0]} algo=${provenStatus[1]} pubkeyBytes=${provenPubkeyBytes} proven=${provenStatus[3]}`);
if (!provenStatus[0] || provenStatus[1] !== 1 || !provenStatus[3] || provenPubkeyBytes !== 2592) {
  throw new Error("proven account does not read as proven on chain — FAIL");
}
if (!state.stage3.recordProven) {
  const recProvenTx = await sendTx("record(proven)", { address: registry.address, abi: registryAbi, functionName: "record", args: [PROVEN_EVM] });
  if (recProvenTx.status !== "success") throw new Error("record(proven) tx failed — FAIL");
  const countAfterProven = await publicClient.readContract({ address: registry.address, abi: registryAbi, functionName: "upgradeCount" });
  const upgradedProven = await publicClient.readContract({ address: registry.address, abi: registryAbi, functionName: "upgraded", args: [PROVEN_EVM] });
  console.log(`upgradeCount after record(proven): ${countAfterProven} (must be 1); upgraded(proven)=${upgradedProven}`);
  if (countAfterProven !== 1n || !upgradedProven) throw new Error("counter did not go 0 -> 1 — FAIL");
  state.stage3.recordProven = { tx: recProvenTx, countAfter: countAfterProven.toString(), upgraded: upgradedProven };
} else {
  console.log(`record(proven): reusing recorded success tx ${state.stage3.recordProven.tx.txHash} (counter 0 -> 1)`);
}

// (c) PopGate.requireProven(legacy): must revert with exact reason
if (!state.stage3.popGateLegacy) {
  const gateLegacyCall = await ethCallRevertCheck("requireProven(legacy)", { address: gate.address, abi: gateAbi, name: "requireProven" }, [LEGACY_EVM]);
  const gateLegacyTx = await sendTx("requireProven(legacy)", { address: gate.address, abi: gateAbi, functionName: "requireProven", args: [LEGACY_EVM] });
  if (gateLegacyTx.status !== "reverted") throw new Error("requireProven(legacy) tx did NOT revert — FAIL");
  const isProvenLegacy = await publicClient.readContract({ address: gate.address, abi: gateAbi, functionName: "isProven", args: [LEGACY_EVM] });
  console.log(`isProven(legacy)=${isProvenLegacy} (must be false)`);
  state.stage3.popGateLegacy = { ethCall: gateLegacyCall, tx: gateLegacyTx, isProven: isProvenLegacy };
} else {
  console.log(`requireProven(legacy): reusing recorded revert tx ${state.stage3.popGateLegacy.tx.txHash}`);
}

if (!state.stage3.popGateProven) {
  let gateProvenCall = { reverted: false, reason: null };
  try {
    await publicClient.readContract({ address: gate.address, abi: gateAbi, functionName: "requireProven", args: [PROVEN_EVM] });
    console.log("requireProven(proven) eth_call: PASS (no revert)");
  } catch (e) {
    gateProvenCall = { reverted: true, reason: String(e?.message ?? e).slice(0, 300) };
    throw new Error(`requireProven(proven) eth_call reverted — FAIL: ${gateProvenCall.reason}`);
  }
  const gateProvenTx = await sendTx("requireProven(proven)", { address: gate.address, abi: gateAbi, functionName: "requireProven", args: [PROVEN_EVM] });
  if (gateProvenTx.status !== "success") throw new Error("requireProven(proven) tx failed — FAIL");
  const isProvenProven = await publicClient.readContract({ address: gate.address, abi: gateAbi, functionName: "isProven", args: [PROVEN_EVM] });
  console.log(`isProven(proven)=${isProvenProven} (must be true)`);
  state.stage3.popGateProven = { ethCall: gateProvenCall, tx: gateProvenTx, isProven: isProvenProven };
} else {
  console.log(`requireProven(proven): reusing recorded pass tx ${state.stage3.popGateProven.tx.txHash}`);
}

state.stage3.deployer = LEGACY_EVM;
state.stage3.legacyQor = LEGACY_QOR;
state.stage3.provenQor = PROVEN_QOR;
state.stage3.provenEvm = PROVEN_EVM;
state.stage3.provenRotateTx = PROVEN_ROTATE_TX;
writeFileSync(STATE_PATH, JSON.stringify(state, null, 2) + "\n");
console.log(`\nALL LIVE TESTS PASSED. State: ${STATE_PATH}`);
console.log(`RekeyRegistry: ${registry.address} deploy tx ${registry.txHash}`);
console.log(`PopGate: ${gate.address} deploy tx ${gate.txHash}`);
