// Tests for the REST proxy: routing allow-list, method gate, rate limit,
// and one live proxied read against the real testnet REST endpoint.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter, createServerInstance, createWatcherChecker, rateLimitKey, routeFor, watcherStatusFromEvents } from "../server.mjs";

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

describe("watcherStatusFromEvents (pure)", () => {
  const ev = (type, timestamp) => ({ event: { type, timestamp } });
  it("200 ok when the newest lifecycle event is server_available", () => {
    const r = watcherStatusFromEvents([ev("server_available", "2026-12-05T06:05:06Z")]);
    assert.equal(r.http, 200);
    assert.equal(r.body.status, "ok");
    assert.equal(r.body.at, "2026-12-05T06:05:06Z");
  });
  it("503 down when the newest lifecycle event is server_failed", () => {
    const r = watcherStatusFromEvents([ev("server_failed", "2026-12-05T05:53:28Z")]);
    assert.equal(r.http, 503);
    assert.equal(r.body.status, "down");
  });
  it("skips non-lifecycle events (plan_changed on top of a crash)", () => {
    // Real shape from 5 Dec: plan_changed 06:06:25, server_failed 06:06:25.
    const r = watcherStatusFromEvents([
      ev("plan_changed", "2026-12-05T06:06:25Z"),
      ev("server_failed", "2026-12-05T06:06:25Z"),
    ]);
    assert.equal(r.http, 503);
    assert.equal(r.body.status, "down");
    const ok = watcherStatusFromEvents([
      ev("plan_changed", "2026-12-05T06:06:25Z"),
      ev("server_available", "2026-12-05T06:05:06Z"),
    ]);
    assert.equal(ok.http, 200);
    assert.equal(ok.body.status, "ok");
  });
  it("503 unknown when there is no lifecycle event", () => {
    assert.equal(watcherStatusFromEvents([]).body.status, "unknown");
    assert.equal(
      watcherStatusFromEvents([ev("plan_changed", "2026-12-05T06:06:25Z")])
        .body.status,
      "unknown",
    );
    assert.equal(watcherStatusFromEvents(null).body.status, "unknown");
  });
});

describe("createWatcherChecker", () => {
  const savedKey = process.env.RENDER_API_KEY;
  const setKey = (v) => {
    if (v === undefined) delete process.env.RENDER_API_KEY;
    else process.env.RENDER_API_KEY = v;
  };
  const stubFetch = (events, calls) => async () => {
    calls.push(1);
    return { ok: true, json: async () => events };
  };
  const ev = (type) => ({ event: { type, timestamp: "2026-12-05T06:05:06Z" } });

  it("returns 200 on server_available and caches for 60 s", async () => {
    setKey("test-key");
    try {
      let t = 0;
      const calls = [];
      const check = createWatcherChecker({
        fetchImpl: stubFetch([ev("server_available")], calls),
        now: () => t,
      });
      assert.equal((await check()).http, 200);
      assert.equal((await check()).http, 200);
      assert.equal(calls.length, 1); // second call served from cache
      t += 61_000; // past the TTL
      assert.equal((await check()).http, 200);
      assert.equal(calls.length, 2); // refetched
    } finally {
      setKey(savedKey);
    }
  });

  it("serves the stale cache when Render blips, 503 unknown with no cache", async () => {
    setKey("test-key");
    try {
      let t = 0;
      let calls = 0;
      let fail = false;
      const fetchImpl = async () => {
        calls++;
        if (fail) throw new Error("boom");
        return { ok: true, json: async () => [ev("server_available")] };
      };
      const check = createWatcherChecker({ fetchImpl, now: () => t });
      assert.equal((await check()).http, 200);
      assert.equal(calls, 1);
      fail = true;
      t += 61_000; // past the TTL, so it refetches — and Render fails
      const stale = await check();
      assert.equal(stale.http, 200); // stale cache served, not a flap
      assert.equal(stale.body.status, "ok");
      assert.equal(calls, 2);
      // A fresh checker with no cache and a failing fetch -> unknown.
      const fresh = createWatcherChecker({ fetchImpl, now: () => t });
      const r = await fresh();
      assert.equal(r.http, 503);
      assert.equal(r.body.status, "unknown");
    } finally {
      setKey(savedKey);
    }
  });

  it("503 unknown when RENDER_API_KEY is not configured", async () => {
    setKey(undefined);
    try {
      const check = createWatcherChecker({
        fetchImpl: async () => {
          throw new Error("must not be called");
        },
      });
      const r = await check();
      assert.equal(r.http, 503);
      assert.equal(r.body.status, "unknown");
    } finally {
      setKey(savedKey);
    }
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

  it(
    "GET /watcher-health returns a watcher status, never a 429",
    withServer(async (base) => {
      const get = () =>
        fetch(`${base}/watcher-health`, {
          headers: { "x-forwarded-for": "1.2.3.4" },
        });
      // Without RENDER_API_KEY in the test env this is 503 unknown; with
      // a key it is the live watcher state (200 ok / 503 down). Either
      // way the route must answer JSON and never hit the rate limiter.
      for (let i = 0; i < 65; i++) {
        const res = await get();
        assert.notEqual(res.status, 429);
        const body = await res.json();
        assert.ok(["ok", "down", "unknown"].includes(body.status));
        assert.equal(body.service, "clawback-watcher");
      }
    }),
  );
});
