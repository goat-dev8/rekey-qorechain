// Rekey record relayer — submits RekeyRegistry.recordWithSignature for a
// QoreX signArbitrary signature the page collected, and (since 30 Nov
// 2026) RekeyRegistry.record for the unsigned path: the escape hatch
// for the stale-signer dead end (R2, docs/EVIDENCE.md). After a rotation
// QoreX keeps signing with the pre-rotation key, so no signature from
// that wallet can ever verify against the current proven key — the
// signed path is closed for that account, but the unsigned record()
// only checks that the current key IS proven, so the relayer can still
// record the upgrade from its own key. Honest limit, stated in the
// panel too: an unsigned record proves the key is proven, not that
// the requester holds it — anyone can record any proven account, and
// the counter counts proven keys, not owner proofs.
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
// Flow per request (signed):
//   1. Validate the shape (address, record text, 4627-byte signature).
//   2. Pre-flight eth_call to Registry.verifyRecord — the contract's own
//      view. A false there is a 400; a missing function (old registry
//      without recordWithSignature) is a 502 "redeploy pending".
//   3. Broadcast recordWithSignature from the relayer key, wait for the
//      receipt, return { txHash }.
//
// Flow per request (unsigned, POST /record-unsigned, body {account}):
//   1. Validate the shape (address only — no signature exists).
//   2. Pre-flight eth_call to Registry.record itself: a revert means the
//      key is not proven now (400, with the chain's reason); any other
//      pre-flight failure is a 502.
//   3. Broadcast record(account) from the relayer key, wait for the
//      receipt, return { txHash }.
//
// Testnet only (qorechain-diana, EVM 9800). Rate limit: 10 POSTs/minute
// per client IP. Body cap 64 KB (a signature is ~9.3 KB of hex).
//
// N-3 (29 Nov 2026, round 3): GET /health is EXEMPT from the rate
// limit — it is answered before the limiter runs. Before this fix the
// limiter ran first, so Render's own health checker (healthCheckPath
// /health, every few seconds, no X-Forwarded-For of its own) shared
// one 10/min bucket with all other XFF-less traffic, tripped 429s on
// /health, and Render marked the service unhealthy and restarted it —
// the ~50% fast-502 windows pass 3 saw. A health probe must never be
// able to fail the service it is checking.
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

/** Validate a POST /record-unsigned body. Returns the normalised
 *  account. Pure. The unsigned path carries no signature and no record
 *  text — the contract's record() re-derives everything from chain
 *  state — so the address is the whole body. */
export function validateUnsignedRecordRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("body must be a JSON object");
  }
  const { account } = body;
  if (typeof account !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(account)) {
    throw new Error("account must be a 0x address");
  }
  return { account: account.toLowerCase() };
}

/**
 * Default unsigned submit: pre-flight eth_call to Registry.record
 * itself, then broadcast record(account) from the relayer key.
 * The pre-flight IS the contract's proven check — a revert there
 * means the key is not proven now, so it is a 400 carrying the
 * chain's reason; anything else failing the pre-flight (timeout,
 * RPC down) is a 502, same as the signed path. Gas: record() is
 * the cheap half of the signed call (no signature verification),
 * 500,000 is far above the ~60k it uses.
 */
export async function submitUnsignedRecordTx({
  rpcUrl,
  registryAddress,
  privateKey,
  account,
}) {
  const { ethers } = await import("ethers");
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  try {
    const iface = new ethers.Interface(["function record(address account)"]);
    let callError = null;
    try {
      await withTimeout(
        provider.call({
          to: registryAddress,
          data: iface.encodeFunctionData("record", [account]),
        }),
        PRE_FLIGHT_TIMEOUT_MS,
        "registry pre-flight timed out after 30s",
      );
    } catch (err) {
      callError = err;
    }
    if (callError) {
      const message =
        callError instanceof Error ? callError.message : "unknown error";
      const isRevert =
        callError?.code === "CALL_EXCEPTION" || /revert/i.test(message);
      if (isRevert) {
        const reason =
          typeof callError?.reason === "string" && callError.reason
            ? `: ${callError.reason}`
            : "";
        const error = new Error(
          "the chain refuses this unsigned record — the account's key " +
            "is not proven now" +
            reason,
        );
        error.status = 400;
        throw error;
      }
      const error = new Error(
        "registry pre-flight failed: " + message,
      );
      error.status = 502;
      throw error;
    }
    const wallet = new ethers.Wallet(privateKey, provider);
    const registry = new ethers.Contract(registryAddress, iface, wallet);
    const tx = await registry.record(account, {
      gasLimit: 500_000,
    });
    const receipt = await withTimeout(
      tx.wait(),
      TX_WAIT_TIMEOUT_MS,
      "record transaction was not mined within 120s",
    );
    if (receipt.status !== 1) {
      const error = new Error("record transaction reverted on chain");
      error.status = 502;
      throw error;
    }
    return tx.hash;
  } finally {
    // Same leak guard as the signed path (see submitRecordTx).
    try {
      provider.destroy();
    } catch {
      // Already torn down; nothing to do.
    }
  }
}

/**
 * Default submit: pre-flight verifyRecord, then broadcast
 * recordWithSignature from the relayer key. `ethers` is imported
 * dynamically so the pure validation + the test suite do not need it
 * installed; Render installs it (package.json dependency) at build.
 *
 * Hardening (N-3 round 3): the provider is destroyed in a finally
 * (its polling loop otherwise lives forever after each submit), and
 * the pre-flight call and tx.wait() both race a timeout — a hung RPC
 * must fail the request, never hang the handler forever.
 */
const PRE_FLIGHT_TIMEOUT_MS = 30_000;
const TX_WAIT_TIMEOUT_MS = 120_000;

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    timeout,
  ]);
}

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
  try {
    const iface = new ethers.Interface([
      "function verifyRecord(address account, bytes32 newKeyHash, bytes signature) returns (bool)",
      "function recordWithSignature(address account, bytes32 newKeyHash, bytes signature)",
    ]);
    let valid;
    try {
      const raw = await withTimeout(
        provider.call({
          to: registryAddress,
          data: iface.encodeFunctionData("verifyRecord", [
            account,
            newKeyHash,
            signature,
          ]),
        }),
        PRE_FLIGHT_TIMEOUT_MS,
        "registry pre-flight timed out after 30s",
      );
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
    const receipt = await withTimeout(
      tx.wait(),
      TX_WAIT_TIMEOUT_MS,
      "record transaction was not mined within 120s",
    );
    if (receipt.status !== 1) {
      const error = new Error("record transaction reverted on chain");
      error.status = 502;
      throw error;
    }
    return tx.hash;
  } finally {
    // The provider polls the chain forever unless destroyed — one
    // leaked polling loop per submit would pile up on a long-lived
    // service. destroy() is safe to call even if the call above threw.
    try {
      provider.destroy();
    } catch {
      // Already torn down; nothing to do.
    }
  }
}

function sendJson(res, status, obj) {
  // Defensive: a write to a destroyed response (client gone) must not
  // throw out of the handler and kill the process (N-3 round 3).
  try {
    const body = JSON.stringify(obj);
    res.writeHead(status, {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
      "cache-control": "no-store",
    });
    res.end(body);
  } catch {
    try {
      res.destroy();
    } catch {
      // Already gone; nothing to do.
    }
  }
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
 * to the live submitRecordTx above); `submitUnsigned` likewise
 * (defaults to submitUnsignedRecordTx); `privateKey` is required
 * outside tests, when the default submits are used.
 */
export function createRelayerServer({
  registryAddress,
  rpcUrl = DEFAULT_RPC_URL,
  privateKey,
  submit = submitRecordTx,
  submitUnsigned = submitUnsignedRecordTx,
  rateLimitPerMinute = 10,
} = {}) {
  if (!registryAddress) throw new Error("registryAddress is required");
  const allow = createRateLimiter(rateLimitPerMinute);
  const server = createServer((req, res) => {
    // Top-level guard (N-3 round 3): an async http handler's
    // rejection is an unhandled rejection, and Node exits on one — a
    // single weird request (e.g. new URL() throwing on a malformed
    // request-target) must never take the whole service down. Log it
    // and answer 500 instead, if the response is still writable.
    handleRequest(req, res).catch((err) => {
      console.error("rekey-record-relayer: unhandled request error", err);
      if (!res.headersSent && !res.writableEnded) {
        sendJson(res, 500, { error: "relayer failed" });
      } else if (!res.writableEnded) {
        try {
          res.end();
        } catch {
          // Client already gone.
        }
      }
    });
  });

  async function handleRequest(req, res) {
    // Health FIRST, before the rate limiter (N-3 round 3): the
    // Render health checker hits /health every few seconds without
    // its own X-Forwarded-For, and rate-limiting it made Render
    // restart the service. /health is a static 200 and costs
    // nothing; it must never consume a rate-limit token.
    let url;
    try {
      url = new URL(req.url ?? "/", "http://relayer");
    } catch {
      sendJson(res, 400, { error: "malformed request target" });
      return;
    }
    if (req.method === "GET" && url.pathname === "/health") {
      sendJson(res, 200, { ok: true, service: "rekey-record-relayer" });
      return;
    }
    const ip = rateLimitKey(req);
    if (!allow(ip)) {
      sendJson(res, 429, { error: "rate limited: try again in a minute" });
      return;
    }
    const isRecord = url.pathname === "/record";
    const isUnsigned = url.pathname === "/record-unsigned";
    if (!isRecord && !isUnsigned) {
      sendJson(res, 404, { error: "unknown path" });
      return;
    }
    if (req.method !== "POST") {
      sendJson(res, 405, {
        error: isUnsigned
          ? "only POST /record-unsigned is accepted"
          : "only POST /record is accepted",
      });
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
    if (isUnsigned) {
      let parts;
      try {
        parts = validateUnsignedRecordRequest(parsed);
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : "invalid record",
        });
        return;
      }
      try {
        const txHash = await submitUnsigned({
          rpcUrl,
          registryAddress,
          privateKey,
          account: parts.account,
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
  }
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
  // Log, don't die, on a stray uncaught error (N-3 round 3): the
  // request handler already catches per-request failures, but a
  // failure outside any request must not silently restart the
  // service and open another 502 window either. This service is
  // stateless (in-memory limiter only), so staying up is safe.
  process.on("uncaughtException", (err) => {
    console.error("rekey-record-relayer: uncaughtException", err);
  });
  process.on("unhandledRejection", (reason) => {
    console.error("rekey-record-relayer: unhandledRejection", reason);
  });
  const server = createRelayerServer({
    registryAddress,
    rpcUrl: process.env.EVM_RPC_URL ?? DEFAULT_RPC_URL,
    privateKey,
  });
  server.listen(port, () => {
    console.log(`rekey-record-relayer listening on :${port}`);
  });
}
