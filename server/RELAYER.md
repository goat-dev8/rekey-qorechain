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
  `POST /record` + `GET /health` exist.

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
