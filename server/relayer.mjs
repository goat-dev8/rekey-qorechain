// Rekey record relayer — submits RekeyRegistry.recordWithSignature for a
// QoreX signArbitrary signature the page collected.
//
// What it is: a tiny POST-only service. The page cannot submit the record
// itself (that would need a funded EVM key in the browser), so this
// service holds the funded relayer key and broadcasts the transaction.
//
// What it is NOT: a custodian. The contract verifies the ML-DSA-87
// signature on chain (pqcVerify over the prefixed record text, against
// the account's CURRENT proven key). The relayer can censor a record but
// can never forge one, and it never sees a secret — the request carries
// only a public address, public record text, and a signature.
//
// Secrets: the relayer key lives ONLY in the server env
// (RELAYER_PRIVATE_KEY on Render, set in the dashboard, sync:false in
// render yaml). It is never in this repo, never in the page, never
// logged. The read-only proxy (server.mjs) stays GET-only and cannot
// submit anything — this is a separate service on purpose.
//
// Flow per request:
//   1. Validate the shape (address, record text, 4627-byte signature).
//   2. Pre-flight eth_call to Registry.verifyRecord — the contract's own
//      view. A false there is a 400; a missing function (old registry
//      without recordWithSignature) is a 502 "redeploy pending".
//   3. Broadcast recordWithSignature from the relayer key, wait for the
//      receipt, return { txHash }.
//
// Testnet only (qorechain-diana, EVM 9800). Rate limit: 10 POSTs/minute
// per client IP. Body cap 64 KB (a signature is ~9.3 KB of hex).
import { createServer } from "node:http";
import { createRateLimiter, rateLimitKey } from "./server.mjs";

export const DEFAULT_RPC_URL = "https://evm-testnet.qore.host";
export const SIGNATURE_BYTES = 4627;
const MAX_BODY_BYTES = 64 * 1024;

/** Validate a POST /record body. Returns the normalised parts. Pure. */
export function validateRecordRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("body must be a JSON object");
  }
  const { account, data, signature } = body;
  if (typeof account !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(account)) {
    throw new Error("account must be a 0x address");
  }
  if (typeof data !== "string") {
    throw new Error("data must be the record text");
  }
  const parts = data.split("|");
  if (parts.length !== 3 || parts[0] !== "rekey:record") {
    throw new Error("data must be rekey:record|<address>|<newKeyHash>");
  }
  if (parts[1].toLowerCase() !== account.toLowerCase()) {
    throw new Error("data address does not match account");
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(parts[2])) {
    throw new Error("data newKeyHash must be a 0x 32-byte hash");
  }
  if (
    typeof signature !== "string" ||
    !/^0x[0-9a-fA-F]+$/.test(signature) ||
    (signature.length - 2) / 2 !== SIGNATURE_BYTES
  ) {
    throw new Error(
      "signature must be a 0x 4627-byte ML-DSA-87 signature",
    );
  }
  return {
    account: account.toLowerCase(),
    data,
    signature: signature.toLowerCase(),
    newKeyHash: parts[2].toLowerCase(),
  };
}

/**
 * Default submit: pre-flight verifyRecord, then broadcast
 * recordWithSignature from the relayer key. `ethers` is imported
 * dynamically so the pure validation + the test suite do not need it
 * installed; Render installs it (package.json dependency) at build.
 */
export async function submitRecordTx({
  rpcUrl,
  registryAddress,
  privateKey,
  account,
  data,
  signature,
  newKeyHash,
}) {
  const { ethers } = await import("ethers");
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const iface = new ethers.Interface([
    "function verifyRecord(address account, bytes32 newKeyHash, bytes signature) returns (bool)",
    "function recordWithSignature(address account, bytes32 newKeyHash, bytes signature)",
  ]);
  let valid;
  try {
    const raw = await provider.call({
      to: registryAddress,
      data: iface.encodeFunctionData("verifyRecord", [
        account,
        newKeyHash,
        signature,
      ]),
    });
    [valid] = iface.decodeFunctionResult("verifyRecord", raw);
  } catch (err) {
    const error = new Error(
      "registry pre-flight failed — the deployed registry may not have " +
        "recordWithSignature yet (redeploy pending): " +
        (err instanceof Error ? err.message : "unknown error"),
    );
    error.status = 502;
    throw error;
  }
  if (!valid) {
    const error = new Error(
      "the chain refuses this record: the key is not proven now, the " +
        "hash is not the current key, or the signature does not verify",
    );
    error.status = 400;
    throw error;
  }
  const wallet = new ethers.Wallet(privateKey, provider);
  const registry = new ethers.Contract(registryAddress, iface, wallet);
  const tx = await registry.recordWithSignature(account, newKeyHash, signature, {
    gasLimit: 1_000_000,
  });
  const receipt = await tx.wait();
  if (receipt.status !== 1) {
    const error = new Error("record transaction reverted on chain");
    error.status = 502;
    throw error;
  }
  return tx.hash;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "cache-control": "no-store",
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("request body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Build the relayer server. `submit` is injectable for tests (defaults
 * to the live submitRecordTx above); `privateKey` is required outside
 * tests, when the default submit is used.
 */
export function createRelayerServer({
  registryAddress,
  rpcUrl = DEFAULT_RPC_URL,
  privateKey,
  submit = submitRecordTx,
  rateLimitPerMinute = 10,
} = {}) {
  if (!registryAddress) throw new Error("registryAddress is required");
  const allow = createRateLimiter(rateLimitPerMinute);
  const server = createServer(async (req, res) => {
    const ip = rateLimitKey(req);
    if (!allow(ip)) {
      sendJson(res, 429, { error: "rate limited: try again in a minute" });
      return;
    }
    const url = new URL(req.url ?? "/", "http://relayer");
    if (req.method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, { ok: true, service: "rekey-record-relayer" });
      return;
    }
    if (url.pathname !== "/record") {
      sendJson(res, 404, { error: "unknown path" });
      return;
    }
    if (req.method !== "POST") {
      sendJson(res, 405, { error: "only POST /record is accepted" });
      return;
    }
    let parsed;
    try {
      const raw = await readBody(req);
      parsed = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: "body must be valid JSON under 64 KB" });
      return;
    }
    let parts;
    try {
      parts = validateRecordRequest(parsed);
    } catch (err) {
      sendJson(res, 400, {
        error: err instanceof Error ? err.message : "invalid record",
      });
      return;
    }
    try {
      const txHash = await submit({
        rpcUrl,
        registryAddress,
        privateKey,
        ...parts,
      });
      sendJson(res, 200, { txHash });
    } catch (err) {
      const status =
        err instanceof Error && typeof err.status === "number"
          ? err.status
          : 502;
      sendJson(res, status, {
        error:
          err instanceof Error ? err.message : "relayer failed to submit",
      });
    }
  });
  return server;
}

const isMain =
  process.argv[1] &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const registryAddress = process.env.REGISTRY_ADDRESS;
  const privateKey = process.env.RELAYER_PRIVATE_KEY;
  if (!registryAddress) {
    console.error("rekey-record-relayer: REGISTRY_ADDRESS is required");
    process.exit(1);
  }
  if (!privateKey) {
    console.error("rekey-record-relayer: RELAYER_PRIVATE_KEY is required");
    process.exit(1);
  }
  const port = Number(process.env.PORT ?? "3001");
  const server = createRelayerServer({
    registryAddress,
    rpcUrl: process.env.EVM_RPC_URL ?? DEFAULT_RPC_URL,
    privateKey,
  });
  server.listen(port, () => {
    console.log(`rekey-record-relayer listening on :${port}`);
  });
}
