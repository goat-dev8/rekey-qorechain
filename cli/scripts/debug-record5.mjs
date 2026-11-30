// Debug: why did the relayer refuse acct-5's record? Calls statusOf +
// verifyRecord directly via eth_call and prints the raw answers.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const EVM_RPC = "https://evm-testnet.qore.host";
const REGISTRY = "0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd";
const EVM = "0x00fa98944ebf227e06aae9c02d3308e5c1439a01";

const { keccak256, encodeFunctionData, decodeFunctionResult, parseAbi } = await import("viem");
const { mldsa87 } = await import("@qorechain/pqc");

const newKeyDoc = JSON.parse(
  readFileSync(join(process.env.HOME, "workspace/qorechain-friend/rekey-gap-keys/acct-5/new-key.json"), "utf8"),
);
const newPub = new Uint8Array(Buffer.from(newKeyDoc.pqc_public_key, "hex"));
const newSec = new Uint8Array(Buffer.from(newKeyDoc.pqc_secret_key, "hex"));
const newKeyHash = keccak256(newPub);
console.log("newKeyHash:", newKeyHash);

const abi = parseAbi([
  "function statusOf(address account) view returns (bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)",
  "function verifyRecord(address account, bytes32 newKeyHash, bytes signature) view returns (bool)",
  "function upgradeCount() view returns (uint256)",
]);
async function call(data) {
  const res = await fetch(EVM_RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: REGISTRY, data }, "latest"] }),
  }).then((r) => r.json());
  if (res.error) throw new Error(JSON.stringify(res.error));
  return res.result;
}

const statusRaw = await call(encodeFunctionData({ abi, functionName: "statusOf", args: [EVM] }));
const [registered, algorithmId, pubkey, possessionProven] = decodeFunctionResult({ abi, functionName: "statusOf", data: statusRaw });
console.log("statusOf:", { registered, algorithmId, possessionProven, pubkeyLen: pubkey.length, pubkeyMatch: pubkey.toLowerCase() === `0x${Buffer.from(newPub).toString("hex")}` });
console.log("on-chain pubkey keccak:", keccak256(pubkey));

const recordText = `rekey:record|${EVM}|${newKeyHash.toLowerCase()}`;
const bytes = new Uint8Array(new TextEncoder().encode(`qorechain-msg-v1|qorechain-diana|${recordText}`));
const sig = mldsa87.sign(newSec, bytes);
console.log("local verify:", mldsa87.verify(newPub, bytes, sig), "sig bytes:", sig.length);
const verifyRaw = await call(encodeFunctionData({
  abi, functionName: "verifyRecord",
  args: [EVM, newKeyHash, `0x${Buffer.from(sig).toString("hex")}`],
}));
const ok = decodeFunctionResult({ abi, functionName: "verifyRecord", data: verifyRaw });
console.log("verifyRecord:", ok);

const countRaw = await call(encodeFunctionData({ abi, functionName: "upgradeCount" }));
console.log("upgradeCount:", decodeFunctionResult({ abi, functionName: "upgradeCount", data: countRaw }).toString());
