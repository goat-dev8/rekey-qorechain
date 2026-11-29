# Rekey — web app (testnet only)

Status, proof and registry for post-quantum key upgrades on QoreChain Diana
(EVM chain id 9800). The web app never asks for a key or a secret.

## What it does

- Paste an address (`0x…` or `qor1…`) and read `pqcKeyStatus` live from
  `evm-testnet`: registered, algorithmId, public-key length, possessionProven.
  No wallet is needed — the check is paste-only. QoreX connects only in
  the "Record it" step, for the owner, after a LIVE proven status.
- "Record it" (owner only): QoreX signs
  `rekey:record|<address>|<newKeyHash>` with the account's ML-DSA-87 key
  (`signArbitrary`); the relayer submits it to
  `RekeyRegistry.recordWithSignature`, which verifies on chain that the
  key is proven now AND that it signed. See `../docs/PART_B.md` — the
  step is verified live (day-1 probe A passed 29 Nov 2026: 4,627-byte
  signature, on-chain pqcVerify, tx B181F4AC8…), and it signs through
  the native lane, taking the hybrid signature's post-quantum part
  (`pq.signature`) — never the 64-byte classical field. A coin-60
  account signs the same way once its ML-DSA-87 key is registered
  (verified live 29 Nov 2026, pqcVerify TRUE).
- Shows authz grants, open EVM windows and EIP-7702 consent (REST via `/rest/*`).
- Demo gate: refuses unless the key is a proven ML-DSA-87 key. The gate
  contract address lives in `src/config.ts` (empty until deployed — the UI
  says so and never fakes a pass).
- Registry counter: read from chain once `RekeyRegistry` is deployed; until
  then no number is shown.
- Upgrade panel: QoreX key screen or the local companion CLI. Rotation closes
  EVM windows and deletes 7702 consent — stated on the screen.

## Honesty labels

Every number carries LIVE (read from chain on this visit), RECORDED (committed
tx/file with hash/date) or ILLUSTRATION. `public/snapshot.json` is the
committed fallback so the page never shows 0/NaN when the API is cold.

## Develop

```sh
npm install
npm run dev        # vite dev server, /rest/* proxied to api-testnet
npm run build      # tsc + vite build
npm test           # vitest unit tests
npm run test:e2e   # playwright (needs `npm run preview` on :4191)
```

## Deploy

Vercel, framework Vite. `vercel.json` rewrites `/rest/*` to the Render REST
proxy (`https://rekey-rest-proxy.onrender.com/rest/*`), NOT directly to
api-testnet: the proxy carries the allow-list and the rate limiter, so
browser REST reads must go through it (decision, 2026-11-29 — direct
api-testnet rewrites bypassed both). The SPA falls back to `index.html`
for its routes. Optional env: `VITE_PROXY_URL` for a custom REST proxy
base (default `/rest`); `VITE_RELAYER_URL` for the record relayer base
(default same-origin `/record-relay`, which needs a Vercel rewrite to
the relayer service once it exists — see `../server/RELAYER.md`).

## Routes

- `/` landing
- `/app` dashboard (check address, gate demo, registry counter, upgrade panel)
- `/check/:address` deep link into the same check
