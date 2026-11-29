// Tests for the REST proxy: routing allow-list, method gate, rate limit,
// and one live proxied read against the real testnet REST endpoint.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter, createServerInstance, rateLimitKey, routeFor } from "../server.mjs";

function withServer(fn) {
  return async () => {
    const server = createServerInstance();
    await new Promise((resolve) => server.listen(0, resolve));
    const port = server.address().port;
    try {
      await fn(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  };
}

describe("routeFor (pure)", () => {
  it("allows /rest/qorechain/* and /rest/cosmos/*", () => {
    assert.equal(
      routeFor("GET", "/rest/qorechain/pqc/v1/protocol_features").status,
      200,
    );
    assert.equal(
      routeFor("GET", "/rest/cosmos/bank/v1beta1/balances/qor1x").status,
      200,
    );
  });
  it("refuses other /rest paths", () => {
    assert.equal(routeFor("GET", "/rest/admin/secret").status, 403);
    assert.equal(routeFor("GET", "/rest/").status, 403);
  });
  it("allows only listed /rpc segments", () => {
    assert.equal(routeFor("GET", "/rpc/status").status, 200);
    assert.equal(routeFor("GET", "/rpc/block").status, 200);
    assert.equal(routeFor("GET", "/rpc/broadcast_tx_sync").status, 403);
  });
  it("refuses non-GET and unknown paths", () => {
    assert.equal(routeFor("POST", "/rest/qorechain/pqc/v1/x").status, 405);
    assert.equal(routeFor("GET", "/nope").status, 404);
    assert.equal(routeFor("GET", "/health").health, true);
  });
});

describe("rateLimitKey", () => {
  it("prefers the leftmost X-Forwarded-For entry over the socket address", () => {
    const req = (headers, remoteAddress) => ({
      headers,
      socket: { remoteAddress },
    });
    assert.equal(
      rateLimitKey(req({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }, "10.0.0.9")),
      "1.2.3.4",
    );
    assert.equal(
      rateLimitKey(req({ "x-forwarded-for": " 5.6.7.8 " }, "10.0.0.9")),
      "5.6.7.8",
    );
    assert.equal(rateLimitKey(req({}, "10.0.0.9")), "10.0.0.9");
    assert.equal(rateLimitKey(req({}, undefined)), "unknown");
  });
});

describe("createRateLimiter (pure)", () => {
  it("allows N requests per minute per IP, then refuses", () => {
    let t = 0;
    const allow = createRateLimiter(3, () => t);
    assert.equal(allow("1.2.3.4"), true);
    assert.equal(allow("1.2.3.4"), true);
    assert.equal(allow("1.2.3.4"), true);
    assert.equal(allow("1.2.3.4"), false);
    assert.equal(allow("5.6.7.8"), true); // a different IP is unaffected
    t += 61_000; // next minute
    assert.equal(allow("1.2.3.4"), true);
  });
});

describe("live server", () => {
  it(
    "serves /health",
    withServer(async (base) => {
      const res = await fetch(`${base}/health`);
      assert.equal(res.status, 200);
      assert.equal((await res.json()).ok, true);
    }),
  );

  it(
    "proxies a real REST read and adds CORS",
    withServer(async (base) => {
      const res = await fetch(
        `${base}/rest/qorechain/pqc/v1/protocol_features`,
      );
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("access-control-allow-origin"), "*");
      const data = await res.json();
      assert.ok(Array.isArray(data.features));
      assert.ok(
        data.features.some((f) => f.name === "pqc-rotation-replay-guard"),
      );
    }),
  );

  it(
    "refuses a disallowed path with 403 and a POST with 405",
    withServer(async (base) => {
      assert.equal((await fetch(`${base}/rest/admin/x`)).status, 403);
      assert.equal(
        (await fetch(`${base}/rest/qorechain/pqc/v1/protocol_features`, {
          method: "POST",
        })).status,
        405,
      );
    }),
  );

  it(
    "rate limits per X-Forwarded-For client, not per socket address",
    withServer(async (base) => {
      // /nope (404) consumes a token; /health does not (N-3 round 3).
      const get = (xff) =>
        fetch(`${base}/nope`, { headers: { "x-forwarded-for": xff } });
      for (let i = 0; i < 60; i++) assert.equal((await get("1.2.3.4")).status, 404);
      assert.equal((await get("1.2.3.4")).status, 429); // 61st from A
      assert.equal((await get("5.6.7.8")).status, 404); // B is unaffected
    }),
  );

  it(
    "GET /health stays 200 past the rate limit (N-3 round 3)",
    withServer(async (base) => {
      const get = () =>
        fetch(`${base}/health`, { headers: { "x-forwarded-for": "1.2.3.4" } });
      for (let i = 0; i < 65; i++) assert.equal((await get()).status, 200);
    }),
  );
});
