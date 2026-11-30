# Rekey record relayer — design + deploy decision

Testnet only (qorechain-diana, EVM 9800). The page cannot submit a signed
record itself: that needs a funded EVM key, and a key in the browser is a
secret in the open. So a small server holds the key and broadcasts.

## Decision (29 Nov 2026)

- **Separate Render web service** `rekey-record-relayer` (blueprint:
  `server/relayer-render.yaml`), NOT an addition to the read-only proxy.
  The proxy (`server.mjs`) stays GET-only by design — it can never submit
  a transaction. Mixing a signing key into it would break the property its
  README promises.
- **Key in Render env only**: `RELAYER_PRIVATE_KEY`, `sync: false` in the
  blueprint, set in the Render dashboard. Never in the repo, never in the
  page, never logged, never in a commit or a screenshot.
- **The relayer can censor, never forge.** The contract verifies the
  ML-DSA-87 signature on chain (`recordWithSignature` → `pqcVerify` over
  the prefixed record text, against the account's CURRENT proven key).
  A forged record reverts; a censored one just never lands, and the user
  still holds the signature and can submit it another way.
- **Pre-flight before broadcast**: every request first does an `eth_call`
  to `Registry.verifyRecord`. A false answer is a 400 with the chain's
  reason; a missing function (the OLD registry, without
  `recordWithSignature`) is a 502 "redeploy pending". The relayer never
  broadcasts a transaction the chain would reject.
- **Free plan to start** (same as the proxy). If cold starts make the
  record step slow, upgrade to Starter — a cost decision, not a code one.
- **Rate limit**: 10 POSTs/minute per client IP; 64 KB body cap; only
  `POST /record`, `POST /record-unsigned` + `GET /health` exist.

## Unsigned path — `POST /record-unsigned` (30 Nov 2026)

Escape hatch for the stale-signer dead end (R2, `docs/EVIDENCE.md`):
after a rotation QoreX keeps signing with the pre-rotation key, so no
signature from that wallet can verify against the current proven key
and the signed path is closed for that account. The panel offers
"Record without a signature instead", which POSTs `{account}` here;
the relayer pre-flights an `eth_call` to `Registry.record` itself (a
revert = 400, key not proven now) and broadcasts `record(account)`
from the relayer key. Trust shape differs from the signed path on
purpose: an unsigned record proves the key is proven, not that the
requester holds it — anyone can record any proven account, and the
counter counts proven keys, not owner proofs. The panel says so next
to the button. Same rate limit, same receipt wait, same `{txHash}`
answer. **Deploy note: the live relayer predates this endpoint until
it is redeployed from this commit — until then it answers 404
"unknown path" here, and the panel translates that into "the live
relayer does not offer the unsigned path yet", not a generic error.**

## Alternatives considered

- **A local script instead of a service** (like `probes/relay-record.mjs`,
  run by hand from a funded account): works for the probe, fails for
  strangers — the record step must work for any owner, any time, with no
  human in the loop. Rejected as the product path; kept as the probe path.
- **Submitting from the page with the user's own EVM key**: the user pays
  gas and holds the key — but QoreX's EVM lane refuses
  `eth_sendTransaction` in current builds, and a page-held key is exactly
  what the founder rule forbids. Rejected.
- **Putting the key in Vercel env and submitting from a serverless
  function**: same trust shape as Render, but the repo already deploys
  its backend on Render (the proxy is live there) and the team operates
  one backend host. Rejected for consistency, not for security.

## Deploy

1. Redeploy RekeyRegistry first (docs/PART_B.md) — the relayer refuses
   everything until the deployed registry has `recordWithSignature`.
2. In Render: New → Blueprint, point it at the repo, it picks up
   `server/relayer-render.yaml` (service `rekey-record-relayer`).
   Or manual: New → Web Service, root directory `server`, build
   `npm install`, start `npm run start:relayer`, Node 24.
3. In the dashboard set `REGISTRY_ADDRESS` (new registry) and
   `RELAYER_PRIVATE_KEY` (a funded Diana EVM key — it pays the gas, so
   keep a few QOR in it; it holds no other value).
4. Note the service URL, e.g. `https://rekey-record-relayer.onrender.com`.
5. Point the web app at it: Vercel env `VITE_RELAYER_URL` to that URL
   (or add a `/record-relay/*` rewrite in `web/vercel.json` to it and
   leave `VITE_RELAYER_URL` unset — the page defaults to same-origin
   `/record-relay`).

## LIVE (29 Nov 2026) — deployed + verified

- Service: `rekey-record-relayer` (Render id `srv-dc5svpnf3r2c73856v80`),
  `https://rekey-record-relayer.onrender.com`, plan **starter** (always
  on — a judge's click must not hit a free-plan cold start). Created via
  the Render API (the create call dropped the env vars, so they were set
  afterwards with PUT `/env-vars`; the first deploy failed with exit 1
  because `REGISTRY_ADDRESS` was missing — fixed by setting the vars and
  redeploying).

## N-3 (29 Nov 2026) — fast 502s from the Render proxy, then recovery

- Pass-2 QA saw `GET /health` return 502 twice mid-pass, then 200 at
  the final check. The same window recurred while fixing it: 5
  consecutive 502s (~1s each, Render's own Bad Gateway page — no
  healthy instance behind the proxy) plus a 502 on `POST /record`,
  then 200 (`{"ok":true,"service":"rekey-record-relayer"}`, 1.04s) at
  11:20:35 UTC. The relayer code was not at fault — the Render proxy
  had no instance to reach for several minutes (restart / redeploy /
  wake), then the service came back on its own.
- The blueprint (`server/relayer-render.yaml`) still said `plan: free`
  while this doc and `docs/PART_B.md` record the live service as
  starter — drift, now corrected to starter so a Blueprint sync can
  never silently downgrade it. Whether the dashboard itself still
  holds the starter plan could not be verified from this machine (no
  Render API access here): if the dashboard is actually free, the
  502 window was a sleep/wake cycle and the starter plan is the fix;
  if it is starter, the window was a restart and the plan was never
  the cause. Either way the repo now states starter, and the client
  no longer fails a record inside such a window (below).
- Client fix (web): `submitRecord` and the new `fetchRelayerHealth`
  retry through `fetchRelayerWithRetry` — up to 4 attempts, 5s/10s/20s
  backoff, 20s per-attempt timeout. Retried: a network failure, and a
  502/503/504 whose body is the Render proxy's Bad Gateway page.
  Never retried: a 4xx, and a 502/503/504 whose body is the relayer's
  own JSON `{error}` (e.g. "redeploy pending", or a record tx that
  reverted after broadcast — re-broadcasting that would pay gas again
  for a record the chain already refused). `RecordPanel` shows the
  relayer's liveness (probed on mount) and the submit keeps the
  signature usable when the relayer is down. Residual risk: a window
  longer than the ~35s retry budget still fails the submit — with a
  clear message, and the signature stays valid to retry later.
- The R-5 fix for the landing `/health` probe is in
  `web/src/lib/proxyHealth.ts` (90s timeout, one retry, probe only
  once the proof wall is near the viewport).
- Env on the service: `REGISTRY_ADDRESS` =
  `0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd` (v2 registry),
  `RELAYER_PRIVATE_KEY` = the seed-derived deployer key (testnet only;
  holds ~5,289 QOR, pays the gas), `EVM_RPC_URL` =
  `https://evm-testnet.qore.host`, `NODE_VERSION` = 24.
- Verified live: `GET /health` → `{"ok":true,"service":
  "rekey-record-relayer"}`; `POST /record` with a bad 4627-byte
  signature for the proven account → 400 "the chain refuses this
  record" (the `verifyRecord` pre-flight against the v2 registry
  works); malformed body → 400; `GET /record` → 405; unknown path →
  404.
- Web wiring: `web/vercel.json` has the `/record-relay/*` rewrite to
  the relayer, so the page's `RecordPanel` submits same-origin with no
  `VITE_RELAYER_URL` needed.
- Not yet proven: a full successful record — that needs a team-owned
  proven account (the only proven account so far is not owned by the
  test wallet). The signature itself is verified live: day-1 probe A
  (29 Nov 2026) produced a 4,627-byte ML-DSA-87 signature and the chain
  verified it with pqcVerify (tx B181F4AC8…). Until a full record lands,
  the relayer's 400-on-bad-signature is the live proof that the path
  is wired to the right contract.
6. Verify:
   ```sh
   curl https://<service>/health
   # {"ok":true,"service":"rekey-record-relayer"}
   curl -X POST https://<service>/record -H 'Content-Type: application/json' \
     -d '{"account":"0x0000000000000000000000000000000000000000","data":"x","signature":"0x00"}'
   # 400 {"error":"data must be rekey:record|<address>|<newKeyHash>"}
   ```

## Run locally

```sh
cd server
npm install          # installs ethers (relayer runtime dep)
REGISTRY_ADDRESS=0x… RELAYER_PRIVATE_KEY=0x… npm run start:relayer
npm test             # proxy (10) + relayer tests, no chain needed
```

## Pending (not done by this change)

- The redeploy itself (see docs/PART_B.md) — until then the relayer's
  pre-flight answers 502 and the page shows "relayer not configured".
- Funding the relayer key with testnet QOR.
- Setting `VITE_RELAYER_URL` (or the Vercel rewrite) — until then the
  page posts to same-origin `/record-relay`, which has no target yet.
