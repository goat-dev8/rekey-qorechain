// Tests for the record relayer (server/relayer.mjs).
// Validation + HTTP plumbing only — no ethers, no chain, no secrets.
// The fake `submit` stands in for the live broadcast.
import test from "node:test";
import assert from "node:assert/strict";
import { createRelayerServer, validateRecordRequest, validateUnsignedRecordRequest } from "../relayer.mjs";

const ACCOUNT = "0x4fd1348f5156eb49bd5d4511765317677e3795cc";
const HASH = "0x5f91ee567b07492abc34b325506abb8c867d21ab43cb25bc96c96fac01aba8b7";
const SIG = `0x${"ab".repeat(4627)}`;
const DATA = `rekey:record|${ACCOUNT}|${HASH}`;
const TX_HASH = `0x${"cd".repeat(32)}`;
const UNSIGNED_TX_HASH = `0x${"ee".repeat(32)}`;

function validBody() {
  return { account: ACCOUNT, data: DATA, signature: SIG };
}

test("validateRecordRequest accepts a well-formed record", () => {
  const out = validateRecordRequest(validBody());
  assert.equal(out.account, ACCOUNT);
  assert.equal(out.newKeyHash, HASH);
  assert.equal(out.data, DATA);
});

test("validateRecordRequest rejects mismatched / malformed inputs", () => {
  assert.throws(() => validateRecordRequest(null), /JSON object/);
  assert.throws(
    () => validateRecordRequest({ ...validBody(), account: "0x1234" }),
    /0x address/,
  );
  assert.throws(
    () =>
      validateRecordRequest({
        ...validBody(),
        data: `rekey:record|0x0000000000000000000000000000000000000000|${HASH}`,
      }),
    /does not match account/,
  );
  assert.throws(
    () =>
      validateRecordRequest({
        ...validBody(),
        data: "rekey:record|0x4fd1348f5156eb49bd5d4511765317677e3795cc|0x1234",
      }),
    /32-byte hash/,
  );
  assert.throws(
    () => validateRecordRequest({ ...validBody(), data: "hello" }),
    /rekey:record/,
  );
  assert.throws(
    () => validateRecordRequest({ ...validBody(), signature: `0x${"ab".repeat(100)}` }),
    /4627-byte/,
  );
  assert.throws(
    () => validateRecordRequest({ ...validBody(), signature: "not hex" }),
    /4627-byte/,
  );
});

async function withServer(fn) {
  const server = createRelayerServer({
    registryAddress: "0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd",
    submit: async () => TX_HASH,
    submitUnsigned: async () => UNSIGNED_TX_HASH,
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("GET /health answers ok", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), {
      ok: true,
      service: "rekey-record-relayer",
    });
  });
});

test("GET /health is exempt from the rate limit (N-3 round 3)", async () => {
  await withServer(async (base) => {
    // 15 health probes from one client — over the 10/min POST limit —
    // must all answer 200: Render's health checker shares one bucket
    // with all XFF-less traffic, and rate-limiting it restarted the
    // service in pass 3.
    for (let i = 0; i < 15; i++) {
      const res = await fetch(`${base}/health`, {
        headers: { "x-forwarded-for": "1.2.3.4" },
      });
      assert.equal(res.status, 200);
    }
    // ...and the health probes consumed no tokens: 10 POSTs still pass.
    for (let i = 0; i < 10; i++) {
      const res = await fetch(`${base}/record`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "1.2.3.4",
        },
        body: JSON.stringify(validBody()),
      });
      assert.equal(res.status, 200);
    }
    const limited = await fetch(`${base}/record`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "1.2.3.4",
      },
      body: JSON.stringify(validBody()),
    });
    assert.equal(limited.status, 429);
  });
});

test("a failing submit does not kill the server", async () => {
  const server = createRelayerServer({
    registryAddress: "0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd",
    submit: async () => {
      throw new Error("boom");
    },
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/record`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validBody()),
    });
    assert.equal(res.status, 502);
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("POST /record with a valid body returns the tx hash", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/record`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validBody()),
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { txHash: TX_HASH });
  });
});

test("POST /record with an invalid body is a 400 with a human error", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/record`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...validBody(), signature: "0x1234" }),
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.match(json.error, /4627-byte/);
  });
});

test("POST /record with malformed JSON is a 400", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/record`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json",
    });
    assert.equal(res.status, 400);
  });
});

test("non-POST to /record is a 405; unknown paths are 404", async () => {
  await withServer(async (base) => {
    const get = await fetch(`${base}/record`);
    assert.equal(get.status, 405);
    const missing = await fetch(`${base}/nope`);
    assert.equal(missing.status, 404);
  });
});

// Unsigned path (stale-signer escape hatch, 30 Nov 2026): the
// panel's "Record without a signature instead" POSTs {account} only.
// No signature exists on this path — the contract re-derives
// everything from chain state.

test("validateUnsignedRecordRequest accepts an address, rejects the rest", () => {
  assert.deepEqual(validateUnsignedRecordRequest({ account: ACCOUNT }), {
    account: ACCOUNT,
  });
  assert.deepEqual(
    validateUnsignedRecordRequest({ account: `0x${ACCOUNT.slice(2).toUpperCase()}` }),
    { account: ACCOUNT },
  );
  assert.throws(() => validateUnsignedRecordRequest(null), /JSON object/);
  assert.throws(
    () => validateUnsignedRecordRequest({ account: "0x1234" }),
    /0x address/,
  );
  assert.throws(
    () => validateUnsignedRecordRequest({}),
    /0x address/,
  );
});

test("POST /record-unsigned with a valid body returns the tx hash", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/record-unsigned`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account: ACCOUNT }),
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { txHash: UNSIGNED_TX_HASH });
  });
});

test("POST /record-unsigned with an invalid body is a 400 with a human error", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/record-unsigned`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account: "not-an-address" }),
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.match(json.error, /0x address/);
  });
});

test("non-POST to /record-unsigned is a 405", async () => {
  await withServer(async (base) => {
    const get = await fetch(`${base}/record-unsigned`);
    assert.equal(get.status, 405);
    const json = await get.json();
    assert.match(json.error, /POST \/record-unsigned/);
  });
});

test("an unsigned submit failure does not kill the server", async () => {
  const server = createRelayerServer({
    registryAddress: "0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd",
    submitUnsigned: async () => {
      const err = new Error("the chain refuses this unsigned record");
      err.status = 400;
      throw err;
    },
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/record-unsigned`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account: ACCOUNT }),
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.match(json.error, /refuses this unsigned record/);
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("a submit failure surfaces its message, not a stack", async () => {
  const server = createRelayerServer({
    registryAddress: "0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd",
    submit: async () => {
      const err = new Error("the chain refuses this record");
      err.status = 400;
      throw err;
    },
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/record`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(validBody()),
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.error, "the chain refuses this record");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
