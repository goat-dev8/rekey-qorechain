// Rekey REST proxy — lets the browser web app read QoreChain testnet REST
// and RPC endpoints that do not send CORS headers.
//
// What it is: a tiny read-only GET proxy. No secrets, no keys, no request
// bodies, no POST. It exists ONLY because api-testnet.qore.host and
// rpc-testnet.qore.host send no CORS headers while evm-testnet.qore.host
// does (so the web app talks to the EVM endpoint directly).
//
// Routes:
//   GET /health            -> { ok: true }
//   GET /rest/*            -> https://api-testnet.qore.host/*
//                            allow-listed prefixes: /qorechain/, /cosmos/
//   GET /rpc/*             -> https://rpc-testnet.qore.host/*
//                            allow-listed first segments:
//                            status, health, block, blockchain, tx,
//                            abci_query, validators, net_info
//   anything else          -> 404; any non-GET -> 405
//
// Safety: per-client rate limit (default 60 requests/minute, env
// RATE_LIMIT_PER_MINUTE) keyed by X-Forwarded-For client IP (see
// rateLimitKey — the socket address is shared by all Render users),
// 15 s upstream timeout, 5 MB response cap,
// hop-by-hop headers stripped, upstream query strings passed through
// unchanged. GET /health is exempt from the limiter (N-3 round 3 —
// rate-limiting Render's own health checker restarted the service).
// Responses carry Access-Control-Allow-Origin: * because the
// proxied data is public chain state.
import { createServer } from "node:http";

export const UPSTREAMS = {
  rest: "https://api-testnet.qore.host",
  rpc: "https://rpc-testnet.qore.host",
};

const REST_PREFIXES = ["/qorechain/", "/cosmos/"];
const RPC_SEGMENTS = new Set([
  "status",
  "health",
  "block",
  "blockchain",
  "tx",
  "abci_query",
  "validators",
  "net_info",
]);

const MAX_BODY_BYTES = 5 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 15_000;

export function rateLimitPerMinute() {
  const v = Number(process.env.RATE_LIMIT_PER_MINUTE ?? "60");
  return Number.isFinite(v) && v > 0 ? v : 60;
}

/**
 * Rate-limit key for a request. Behind Render, req.socket.remoteAddress is
 * the Render router's IP, shared by every user — using it as the key puts
 * all users in one 60/min bucket. Prefer the leftmost X-Forwarded-For entry
 * (the client IP Render appends) and fall back to the socket address only
 * when the header is absent. Trust note: XFF is only meaningful behind a
 * proxy that sets/appends it (Render does); this limiter guards fairness
 * of a public read-only proxy, not authentication, so a spoofed header can
 * at most move the requester's own bucket.
 */
export function rateLimitKey(req) {
  const forwarded = req.headers["x-forwarded-for"]
    ?.toString()
    .split(",")[0]
    ?.trim();
  return forwarded || req.socket?.remoteAddress || "unknown";
}

/** In-memory per-IP token bucket. Exported for tests. */
export function createRateLimiter(perMinute, now = Date.now) {
  const buckets = new Map();
  return function allow(ip) {
    const t = now();
    const windowStart = t - 60_000;
    let bucket = buckets.get(ip);
    if (!bucket) {
      bucket = [];
      buckets.set(ip, bucket);
    }
    while (bucket.length > 0 && bucket[0] <= windowStart) bucket.shift();
    if (bucket.length >= perMinute) return false;
    bucket.push(t);
    return true;
  };
}

/** Decide whether a request path may be proxied, and to where. Pure. */
export function routeFor(method, pathname) {
  if (method !== "GET") return { status: 405, reason: "only GET is proxied" };
  if (pathname === "/health") return { status: 200, health: true };
  if (pathname.startsWith("/rest/")) {
    const upstreamPath = pathname.slice("/rest".length);
    if (!REST_PREFIXES.some((p) => upstreamPath.startsWith(p))) {
      return { status: 403, reason: "path not on the /rest allow-list" };
    }
    return { status: 200, upstream: UPSTREAMS.rest + upstreamPath };
  }
  if (pathname.startsWith("/rpc/")) {
    const upstreamPath = pathname.slice("/rpc".length);
    const first = upstreamPath.split("/")[1] ?? "";
    if (!RPC_SEGMENTS.has(first)) {
      return { status: 403, reason: "path not on the /rpc allow-list" };
    }
    return { status: 200, upstream: UPSTREAMS.rpc + upstreamPath };
  }
  return { status: 404, reason: "unknown path" };
}

function sendJson(res, status, obj) {
  // Defensive: a write to a destroyed response (client gone) must not
  // throw out of the handler (N-3 round 3, same fix as the relayer).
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

export function createServerInstance() {
  const allow = createRateLimiter(rateLimitPerMinute());
  const server = createServer((req, res) => {
    // Top-level guard (N-3 round 3): an async http handler's
    // rejection is an unhandled rejection, and Node exits on one — a
    // single weird request must never take the whole service down.
    handleRequest(req, res).catch((err) => {
      console.error("rekey-rest-proxy: unhandled request error", err);
      if (!res.headersSent && !res.writableEnded) {
        sendJson(res, 500, { error: "proxy failed" });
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
    // restart the service — the same failure mode as the relayer,
    // hidden here only by the higher 60/min limit. /health is a
    // static 200 and must never consume a rate-limit token.
    let url;
    try {
      url = new URL(req.url ?? "/", "http://proxy");
    } catch {
      sendJson(res, 400, { error: "malformed request target" });
      return;
    }
    if ((req.method ?? "GET") === "GET" && url.pathname === "/health") {
      sendJson(res, 200, { ok: true, service: "rekey-rest-proxy" });
      return;
    }
    const ip = rateLimitKey(req);
    if (!allow(ip)) {
      res.writeHead(429, {
        "content-type": "application/json",
        "retry-after": "60",
        "access-control-allow-origin": "*",
      });
      res.end(JSON.stringify({ error: "rate limited: try again in a minute" }));
      return;
    }
    const route = routeFor(req.method ?? "GET", url.pathname);
    if (route.health) {
      sendJson(res, 200, { ok: true, service: "rekey-rest-proxy" });
      return;
    }
    if (route.status !== 200 || !route.upstream) {
      sendJson(res, route.status, { error: route.reason });
      return;
    }
    const target = route.upstream + url.search;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const upstream = await fetch(target, {
        signal: controller.signal,
        headers: { accept: "application/json" },
      });
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > MAX_BODY_BYTES) {
        sendJson(res, 502, { error: "upstream response too large" });
        return;
      }
      res.writeHead(upstream.status, {
        "content-type":
          upstream.headers.get("content-type") ?? "application/json",
        "access-control-allow-origin": "*",
        "cache-control": "public, max-age=5",
      });
      res.end(buf);
    } catch (err) {
      const aborted = err instanceof Error && err.name === "AbortError";
      sendJson(res, 502, {
        error: aborted ? "upstream timed out" : "upstream fetch failed",
      });
    } finally {
      clearTimeout(timer);
    }
  }
  return server;
}

const isMain =
  process.argv[1] &&
  import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const port = Number(process.env.PORT ?? "3000");
  // Log, don't die, on a stray uncaught error (N-3 round 3, same
  // reasoning as the relayer: stateless service, staying up is safe).
  process.on("uncaughtException", (err) => {
    console.error("rekey-rest-proxy: uncaughtException", err);
  });
  process.on("unhandledRejection", (reason) => {
    console.error("rekey-rest-proxy: unhandledRejection", reason);
  });
  const server = createServerInstance();
  server.listen(port, () => {
    console.log(`rekey-rest-proxy listening on :${port}`);
  });
}
