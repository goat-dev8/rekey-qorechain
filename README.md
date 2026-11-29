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
  Install name: `npx @qorechain/rekey-cli --address qor1…` (publish pending).
- `server/` — **this executor**: tiny read-only GET proxy so the browser
  can read REST/RPC endpoints that send no CORS headers, plus the
  separate POST-only record relayer. See `server/README.md` and
  `server/RELAYER.md`.
- `docs/PART_B.md` — the Part B1 delivery note: npx name decision,
  signed record, PROBE-GATED items, redeploy + relayer checklist.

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
- Live deployment evidence (addresses, tx hashes, test results):
  [`docs/EVIDENCE.md`](docs/EVIDENCE.md)
- Live rotation (testnet):
  [`322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D`](https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D)

## Deployed contracts (Diana testnet, EVM 9800) — LIVE 29 Nov 2026

> The deployed Registry below is v1 (unsigned `record()` only). The
> signed record (`recordWithSignature`, Part B1) is implemented +
> unit-tested in source but NOT deployed — redeploy required before the
> web app's "Record it" step or the relayer can use it. Checklist:
> `docs/PART_B.md`.

| Contract | Address | Deploy tx |
|---|---|---|
| RekeyRegistry | [`0x0501e1b9c7c28525f759ce6568bdbf1d42ba3345`](https://explore.qore.network/address/0x0501e1b9c7c28525f759ce6568bdbf1d42ba3345) | [`0x710e2ec3fcd53b8f981d6d6abd3f465bd29d8a4f61a3c8c5fd57c116e5f10c17`](https://explore.qore.network/tx/0x710e2ec3fcd53b8f981d6d6abd3f465bd29d8a4f61a3c8c5fd57c116e5f10c17) |
| PopGate | [`0x19632c1e3da259e19f049ed6a5090f40d7f4e797`](https://explore.qore.network/address/0x19632c1e3da259e19f049ed6a5090f40d7f4e797) | [`0xdd87acead39907078e6a0cc1f28a6619dfdb627668bb549d419b31ed10daae5d`](https://explore.qore.network/tx/0xdd87acead39907078e6a0cc1f28a6619dfdb627668bb549d419b31ed10daae5d) |

Live proof: `record()` on the rotated account
(`qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu`) moved the counter 0 → 1 —
tx
[`0x8e1217a3f6a1da6f9d21807fdee9dbe38c50f963f18531e35eef2627df880c7d`](https://explore.qore.network/tx/0x8e1217a3f6a1da6f9d21807fdee9dbe38c50f963f18531e35eef2627df880c7d);
`PopGate.requireProven()` reverts on the legacy account
(`qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz`) — tx
[`0x9fcbb451b727e5ad7060dd3bc3be48252511361aed41c64c5e0f2431ee7e6873`](https://explore.qore.network/tx/0x9fcbb451b727e5ad7060dd3bc3be48252511361aed41c64c5e0f2431ee7e6873)
— and passes on the rotated account — tx
[`0x45cb0b5c5fad4cfe6ce3d78518f96714aae94c7e5e9b58861998c414b4ad9133`](https://explore.qore.network/tx/0x45cb0b5c5fad4cfe6ce3d78518f96714aae94c7e5e9b58861998c414b4ad9133).
