# Rekey — one tap turns a half-protected account into a fully post-quantum one

**Testnet only** (qorechain-diana, EVM chain id 9800). Nothing here claims
mainnet status.

Some accounts registered their post-quantum key with the old message and
never proved possession, so `possessionProven=false` — and apps that enforce
proof of possession refuse them. Re-registering the same key is refused.
`MsgRotatePQCKey` to a fresh ML-DSA-87 key flips `possessionProven` to
`true` and keeps the address.

## Layout

- `contracts/` — on-chain registry + demo gate (other executor).
- `web/` — status page, demo, upgrade panel (other executor). Never sees a
  secret.
- `cli/` — **this executor**: local companion CLI that holds the old key on
  the user's own device and performs the rotation. See `cli/README.md`.
- `server/` — **this executor**: tiny read-only GET proxy so the browser
  can read REST/RPC endpoints that send no CORS headers. See
  `server/README.md`.

## The one rule

A web page must never be able to replace your encryption key. Rotation is
dual-signed (old + new key) and hybrid-signed by the old key, and the chain
refuses rotation through authz — so no website, agent or delegate can
rotate for the owner. The rotation runs in the wallet's own key screen or
in the local companion CLI. The web app is the status, proof and
upgrade-registry layer.

## Quick links

- CLI usage + threat model: [`cli/README.md`](cli/README.md)
- Proxy deploy: [`server/README.md`](server/README.md)
- Live rotation (testnet):
  [`322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D`](https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D)
