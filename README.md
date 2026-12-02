<video src="https://raw.githubusercontent.com/goat-dev8/rekey-qorechain/main/docs/demo.mp4" poster="https://raw.githubusercontent.com/goat-dev8/rekey-qorechain/main/docs/cover.webp" controls preload="metadata" width="100%"></video>

**Watch the demo (2:01, 1080p)** — the full real flow filmed live on the testnet site: check the sample account, rotate the key in QoreX, record the upgrade on chain. Press play above — no YouTube, no download.

# Rekey — turn the key, prove it, record it on chain

[![CI](https://github.com/goat-dev8/rekey-qorechain/actions/workflows/ci.yml/badge.svg)](https://github.com/goat-dev8/rekey-qorechain/actions/workflows/ci.yml)

**Testnet only** — `qorechain-diana`, EVM chain id 9800. Nothing here claims
mainnet status.

Some apps refuse my account because its quantum-safe key was never
checked, and I want one tap to fix it. That is what Rekey does. Some
accounts were set up with the old registration, which never proved the
owner actually holds the key — so apps that demand that proof turn those
accounts away, and registering the same key again is refused. Rekey
checks the account, walks the owner through replacing the old key with
a fresh one (the account address stays the same), proves the replacement
happened, and records it on chain — by reading chain state, never by
taking anyone's word for it. The technical terms for all of this — proof
of possession, key rotation, ML-DSA-87 — are explained further down.

- **Live site:** <https://rekey-app.vercel.app> (landing + `/app` + `/check/:address`)
- **Featured image (project page):** [`docs/cover.webp`](docs/cover.webp) — 2048×1152, the cover uploaded to build.qorechain.io.
- **Live deployment evidence (addresses, tx hashes, receipts):** [`docs/EVIDENCE.md`](docs/EVIDENCE.md)
- **Signed-record design (Part B1):** [`docs/PART_B.md`](docs/PART_B.md)
- **Audit report (QCAI Stage 1):** [`docs/audit/stage-1-2026-11-29.json`](docs/audit/stage-1-2026-11-29.json)

![Rotation diagram](docs/diagrams/hero-rotation.svg)

## The problem in 30 seconds

| | Old key | New key |
|---|---|---|
| Account | `qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz` (`0xB9c49f02fBcFaD4390A255F5647410e2E38d0D48`) | `qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu` (`0x4fd1348f5156eb49bd5d4511765317677e3795cc`) |
| ML-DSA-87 key | 2,592 bytes, registered | 2,592 bytes, registered |
| `possessionProven` | **false** — gates refuse it | **true** — gates accept it |
| Same address? | — | Yes. Rotation keeps the address. |

The sample on the landing page is real and labelled: **17 of 190** recent
signers walked newest-first through REST on 28 Nov 2026 held a legacy key
(`possessionProven=false`). That is a sample, not a census — see the
[honesty table](#honesty-table-what-is-live-what-is-recorded-what-is-not).
Reproduce the method with `node scripts/census-walk.mjs`: it walks
distinct recent signers newest-first and checks each one on chain via
`RekeyRegistry.statusOf`; its latest output is
[`docs/census-output.json`](docs/census-output.json) (re-run 1 Dec 2026:
**1 of 190** legacy over blocks 11078137–11098796). The 28 Nov address
list itself was never committed, so that exact set cannot be re-derived —
the script re-runs the same method on current chain state instead.

## How it works

![Architecture diagram](docs/diagrams/architecture.svg)

1. **Check** — paste any address at `/app` (no wallet, no secret). The page
   reads `pqcKeyStatus` and shows the four values: `registered`,
   `algorithmId`, `pubkey` length, `possessionProven`.
2. **Rotate** — in QoreX's key screen or the local companion CLI
   (`cli/`). Never from a web page: QoreX refuses key management from
   websites, and this page never asks for a key or a secret. See
   [the one rule](#the-one-rule-a-web-page-must-never-rotate-a-key).
3. **Record** — the new key signs the record text with QoreX
   `signArbitrary`; the relayer submits it — or, when the relayer's
   deployer EVM window is exhausted, the account submits its own signed record directly
   with the same function and the same on-chain check; `RekeyRegistry`
   verifies the signature on chain and counts the account. The unsigned
   `record()` path (anyone may call it; the precompile, not the caller,
   decides) is the deployed, live path.

## Deployed contracts — Diana testnet, EVM 9800

## Built with the official starter — `create-qorechain-dapp`

The main app (`web/`) was hand-built before the starter was run, so the
starter output lives in its own folder, structure kept, exactly as the fest
FAQ prescribes for an app built before running `create-qorechain-dapp`:

- **Folder:** [`apps/starter`](apps/starter) — the generated
  `fullstack-web` template (Vite + React + TypeScript + `@qorechain/sdk`),
  plus the QoreX wiring Rekey added in `src/qorex.ts`.
- **Command run:** `npx create-qorechain-dapp apps/starter --template fullstack-web --yes --package-manager npm`
  (create-qorechain-dapp 0.14.0, 30 Nov 2026).
- **What was added on top of the template:** a "QoreX — hybrid transaction"
  section — connect QoreX, then send one hybrid-signed transaction through
  it (a 0.01 QOR self-send via `qorexSignAndBroadcast`; the page shows the
  tx hash, block and `shield`, which must read `shielded`). The template
  itself only reads balances and tokenomics. Endpoints default to the public
  testnet (`https://api-testnet.qore.host`, `https://evm-testnet.qore.host`).
- **Verification:** `npm run build` in `apps/starter` passes (tsc + vite
  build). The live hybrid send is **done**: 30 Nov 2026, VM Chrome +
  QoreX, deployer self-send 0.01 QOR — tx
  [`3637F3A83F3D9C39E5D055B96456EFA92BDE26CFD8C108F4A1E2C80B7370F98C`](https://explore.qore.network/tx/3637F3A83F3D9C39E5D055B96456EFA92BDE26CFD8C108F4A1E2C80B7370F98C),
  height 11014030, code 0, `shield` = shielded, `PQCHybridSignature`
  `algorithm_id` 1 on chain, fee 0.06 QOR. This replaces the unverified
  v2 claim of a starter send (no such tx exists on chain).

Credit: the starter is QoreChain's official template
(`create-qorechain-dapp`, Apache-2.0), used under the fest rule that kits
and templates may be used when credited in the README.

Verified live 29 Nov 2026, 20:52–21:08 EET (EVM head 10,984,659 at first
read; re-confirmed by `scripts/verify-readme.mjs` at head 10,990,159) — see
[verification](#verification-how-every-number-above-was-checked).

| Contract | Address | Deploy tx | Block | Gas used | Code |
|---|---|---|---|---|---|
| RekeyRegistry **v2** | [`0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd`](https://explore.qore.network/address/0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd) | [`0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812`](https://explore.qore.network/tx/0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812) | 10955915 | 906,669 | 3,947 bytes |
| PopGate (demo gate) | [`0x19632c1e3da259e19f049ed6a5090f40d7f4e797`](https://explore.qore.network/address/0x19632c1e3da259e19f049ed6a5090f40d7f4e797) | [`0xdd87acead39907078e6a0cc1f28a6619dfdb627668bb549d419b31ed10daae5d`](https://explore.qore.network/tx/0xdd87acead39907078e6a0cc1f28a6619dfdb627668bb549d419b31ed10daae5d) | 10941351 | 364,390 | 1,439 bytes |

v1 (`0x0501e1b9c7c28525f759ce6568bdbf1d42ba3345`) had no
`recordWithSignature` and is superseded by v2. Deployer for both:
`0xB9c49f02fBcFaD4390A255F5647410e2E38d0D48` (the legacy sample account).

Live services: record relayer
[`https://rekey-record-relayer.onrender.com`](https://rekey-record-relayer.onrender.com)
(`/health` ok) and read proxy
[`https://rekey-rest-proxy.onrender.com`](https://rekey-rest-proxy.onrender.com)
(`/health` ok) — both re-verified live 2 Dec 2026 by
`node scripts/verify-readme.mjs` (all checks passed). The relayer's
deployer EVM window was reopened 1 Dec 2026 ~23:12 EET from QoreX's own
EVM-window screen (tx `0844DB1E…`, 17,280 blocks / 50 txs / 10 QOR cap,
expiry height 11123802); the tenth record went through it (row 16 below,
counter 9 → 10). That window has since **EXPIRED** — REST read 2 Dec 2026
~06:50 EET: `live=false`, expiry height 11123802, 2/50 txs used, chain head
~11,127,663. Until a fresh window is opened from QoreX's EVM-window
screen the relayer cannot broadcast (its `/health` stays 200 — health is
not a window check); the unsigned record path and self-submit still work.
The earlier 30 Nov window (tx
[`6CCA9BFCED15648209E5DFAD0EF672A1A669808657D4C03799C4A13BCE6F67DE`](https://explore.qore.network/tx/6CCA9BFCED15648209E5DFAD0EF672A1A669808657D4C03799C4A13BCE6F67DE),
block 11016378, code 0, gas 187,242/300,000, fee 45,000 uqor — 17,280
blocks / 50 txs / 1,200,000 uqor, expiry 11033658, scope "Any contract")
carried the eighth record the same morning (row 14 below, counter 7 → 8).
Records 5–7 were self-submitted while a window was exhausted — same
function, same signature check, same events — and are labelled as such.

## Proof tables

### The recorded rotation

| | |
|---|---|
| Tx | [`322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D`](https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D) |
| Height / code / gas | 10940416 / 0 / 437,189 |
| Time / fee | 2026-11-29T00:50:13Z / 0.06 QOR (re-derived 29 Nov 2026, 21:29 EET: tx timestamp + fee 60,000 uqor read from the Cosmos receipt — matches `web/src/config.ts` ROTATION_TIME / ROTATION_FEE_UQOR and `cli/src/constants.ts` ROTATE_FEE_UQOR; fee floor 0.1 uqor/gas × 437,189 gas = 43,719 uqor ≤ 60,000 paid) |
| What it did | `MsgRotatePQCKey`: legacy key → fresh ML-DSA-87 key, same address `qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu` |
| New public key | 2,592 bytes, `f3d461e9…` (full bytes in [`web/src/data/provenKey.ts`](web/src/data/provenKey.ts), recorded from this tx) |

### Live state, re-verified 2 Dec 2026 (`node scripts/verify-readme.mjs` passed all checks; counter still 10, head ~11,127,6xx at capture — see rows 11–16 below)

| Call | Result |
|---|---|
| `RekeyRegistry.upgradeCount()` | **10** |
| `upgraded(proven)` / `upgraded(legacy)` | `true` / `false` |
| `upgraded(second proven)` | `true` — `qor15y0qs0prtnv4na0wqzqex6qemf7sfhn3jrz8u4` (`0xa11e083c235cd959f5ee0081936819da7d04de71`), recorded via the relayer 21:24 EET (row 8 below) |
| `upgraded(third proven)` | `true` — `qor1c42r4gh7ar9enn6xx2rnkye4rqgga9px8zcjtf` (`0xc5543aa2fee8cb99cf4632873b133518108e9426`), the R3 simulated outside-user wallet, signed record via QoreX click-through in the browser (row 9 below; full story in `docs/EVIDENCE.md`) |
| `upgraded(fourth proven)` | `true` — `qor1zmxm8fer4y4404gkygp88qx4hnf4wyxmgf3p8e` (`0x16cdb3a723a92b57d51622027380d5bcd35710db`), signed record via the relayer (row 10 below) |
| `upgraded(fifth proven)` | `true` — `qor1rwv7umrnwcx7fjygjfyejhe585mvcy5k2jls8v` (`0x1b99ee6c73760de4c8889249995f343d36cc1296`), self-submitted signed record (row 11 below) |
| `upgraded(sixth proven)` | `true` — `qor1zk805kh5yg864nd99cldwtke3vsn8u62g4zaez` (`0x158efa5af4220faacda52e3ed72ed98b2133f34a`), self-submitted signed record (row 12 below) |
| `upgraded(seventh proven)` | `true` — `qor15nwenut8seaalcudu666gu3epw74a0x8praz3z` (`0xa4dd99f167867bdfe38de6b5a472390bbd5ebcc7`), self-submitted signed record (row 13 below) |
| `upgraded(eighth proven)` | `true` — `qor16vmuyk06r59v3mhevlppak032sfrlsyjl948sg` (`0xd337c259fa1d0ac8eef967c21ed9f154123fc092`), signed record via the relayer (row 14 below) |
| `upgraded(ninth proven)` | `true` — `qor1aczdc7vxfqpp0jl95xk6xqpufj0hvwjfzfcu0f` (`0xee04dc7986480217cbe5a1ada3003c4c9f763a49`), the R2 simulated outside-user wallet, unsigned record via the relayer — live click-through of the stale-signer escape hatch (row 15 below; full story in `docs/EVIDENCE.md` §F-3) |
| `upgraded(tenth proven)` | `true` — `qor1x9h05upvd35v0pus68rx2dg3h4auc9772nry9j` (`0x316Efa702C6c68C78790D1c6653511Bd7bcC17de`), unsigned record via the relayer (row 16 below; full story in `docs/EVIDENCE.md`, live-state note 1 Dec 2026) |
| `pubkeyHash(proven)` | `0x16c2046fa9808b122168434b11e3497ff28365ba68062d36577ff8e9791de8bd` (keccak256 of the current proven key, after the second rotation) |
| `pubkeyHash(second proven)` | `0x12bd338132a443dc56c4060a74b54d7b9c569f919105827ab08699f3135b7c89` (keccak256 of its current proven key; `upgradedAt` 1795980270) |
| `pubkeyHash(third proven)` | `0xa9583114a35b5144b6ca0b1fd4d9cbc692cd42a876e98210dac7d674a08b1b61` (keccak256 of its current proven key; `upgradedAt` 1795988604) |
| `pubkeyHash(fourth proven)` | `0xbd5ee52dcae693f28255aa41f6170ae52c08d51b03091c2c26e45ca3852f3456` (keccak256 of its current proven key; `upgradedAt` 1796003303) |
| `pubkeyHash(fifth proven)` | `0x3c0050c8305c66bbcba478e18a94fa0cae86201eb69ccf5442d76c620722457c` (keccak256 of its current proven key; `upgradedAt` 1796022594) |
| `pubkeyHash(sixth proven)` | `0xbf688371ddec9b4fb90e4004c7e846b89ee8c53a9fae83f2bd11ad64abdab540` (keccak256 of its current proven key; `upgradedAt` 1796022660) |
| `pubkeyHash(seventh proven)` | `0xdae8d8e81fda1f958ebba4777ddca0a8298689170c82f9b6ed2e039347a73051` (keccak256 of its current proven key; `upgradedAt` 1796022806) |
| `pubkeyHash(eighth proven)` | `0x634307fd4b4925fa7f0dd4846c6003b2923a352759b2f6844d0e23919457d5bc` (keccak256 of its current proven key; `upgradedAt` 1796024770) |
| `pubkeyHash(ninth proven)` | `0xdbce66ab655d64119c1b30a44cf8aed18855fc263cde05d4713bfc84fb663ea0` (keccak256 of its current proven key; `upgradedAt` 1796029369) |
| `pubkeyHash(tenth proven)` | `0xfa710d3407da52297cb316abd1def403379b866d00468cce265150b7066df7e0` (keccak256 of its current proven key; `upgradedAt` 1796156410) |
| `statusOf(proven)` | `registered=true, algorithmId=1, pubkey 2592 bytes, possessionProven=true` |
| `statusOf(legacy)` | `registered=true, algorithmId=1, pubkey 2592 bytes, possessionProven=false` |
| `PopGate.isProven(proven)` / `isProven(legacy)` | `true` / `false` |
| `verifyRecord(proven, currentHash, badSig)` | `false` |

### Records and gate checks (receipts re-read 29 Nov 2026)

| # | Test | Tx | Block | Receipt | Result |
|---|---|---|---|---|---|
| 1 | `record(legacy)` on v2 | [`0xd05b70cbc40f1b50570080cd42488310bca41611181e6ef4e418c4dac6a34d90`](https://explore.qore.network/tx/0xd05b70cbc40f1b50570080cd42488310bca41611181e6ef4e418c4dac6a34d90) | 10955917 | `0x0` reverted | PASS — reverts, counter stays 0 |
| 2 | `record(proven)` on v2 | [`0x2f629da4060985d9a0e81c919b2b24905ca1c7e9b2b3871816b5f8aaa947533c`](https://explore.qore.network/tx/0x2f629da4060985d9a0e81c919b2b24905ca1c7e9b2b3871816b5f8aaa947533c) | 10955920 | `0x1`, gas 126,221 | PASS — counter 0 → 1 |
| 3 | `record(proven)` on v1 | [`0x8e1217a3f6a1da6f9d21807fdee9dbe38c50f963f18531e35eef2627df880c7d`](https://explore.qore.network/tx/0x8e1217a3f6a1da6f9d21807fdee9dbe38c50f963f18531e35eef2627df880c7d) | 10941431 | `0x1`, gas 126,060 | PASS — counter 0 → 1 |
| 4 | `record(legacy)` on v1 | [`0xf6e2ddb1c702ecea615acd8b576daf746f9fc715b94d7d98553d99ef99e0cf87`](https://explore.qore.network/tx/0xf6e2ddb1c702ecea615acd8b576daf746f9fc715b94d7d98553d99ef99e0cf87) | 10941353 | `0x0` reverted | PASS — counter stays 0 |
| 5 | `PopGate.requireProven(legacy)` | [`0x9fcbb451b727e5ad7060dd3bc3be48252511361aed41c64c5e0f2431ee7e6873`](https://explore.qore.network/tx/0x9fcbb451b727e5ad7060dd3bc3be48252511361aed41c64c5e0f2431ee7e6873) | 10941447 | `0x0` reverted | PASS — "The key was registered without a proof of possession" |
| 6 | `PopGate.requireProven(proven)` | [`0x45cb0b5c5fad4cfe6ce3d78518f96714aae94c7e5e9b58861998c414b4ad9133`](https://explore.qore.network/tx/0x45cb0b5c5fad4cfe6ce3d78518f96714aae94c7e5e9b58861998c414b4ad9133) | 10941449 | `0x1`, gas 34,712 | PASS |
| 7 | Re-record after a second rotation | [`0x34f537f15b7c8116f4fc81027853a851808c3adeef0d7c79b34fad288db34b87`](https://explore.qore.network/tx/0x34f537f15b7c8116f4fc81027853a851808c3adeef0d7c79b34fad288db34b87) | 10941651 | `0x1`, gas 49,432 | PASS — counter stays 1, stored hash updates to the current key |
| 8 | `recordWithSignature(second proven)` via the relayer | [`0xb593fc1f3bf79674bb81c0cdcdd6bfcbbc7273c895ab87c150b5eefed99ec11d`](https://explore.qore.network/tx/0xb593fc1f3bf79674bb81c0cdcdd6bfcbbc7273c895ab87c150b5eefed99ec11d) | 10986086 | `0x1`, gas 500,000 | PASS — counter 1 → 2. Signed record for the fresh test-owned proven account `qor15y0qs0prtnv4na0wqzqex6qemf7sfhn3jrz8u4` (4,627-byte ML-DSA-87 signature, `verifyRecord` pre-flight `true`); relayer POST returned 200 + this txHash. Receipt gas is 50% of the 1,000,000 limit — the Diana receipt floor, same quirk as row 5. Full steps in `docs/EVIDENCE.md`. |
| 9 | `recordWithSignature(third proven)` via the relayer — first signed record whose signature came from a live QoreX `signArbitrary` click-through in the browser | [`0x87300ad2e646d6110c99b8fe08a052bfe8847c1ee24816a5045f60bd7dceff27`](https://explore.qore.network/tx/0x87300ad2e646d6110c99b8fe08a052bfe8847c1ee24816a5045f60bd7dceff27) | 10987410 | `0x1`, gas 500,000 | PASS — counter 2 → 3. R3 simulated outside-user wallet `qor1c42r4gh7ar9enn6xx2rnkye4rqgga9px8zcjtf` (`0xc5543aa2fee8cb99cf4632873b133518108e9426`), signed in QoreX via the site's RecordPanel, relayer POST 200. `Upgraded` + `RecordSigned` events on the receipt. Receipt gas is the 50% Diana floor (see row 8). |
| 10 | `recordWithSignature(fourth proven)` via the relayer | [`0x5e7df2cb1acb9e79196a8f8fc5fe7117d21530cb69a8e344b072e019c28c7c94`](https://explore.qore.network/tx/0x5e7df2cb1acb9e79196a8f8fc5fe7117d21530cb69a8e344b072e019c28c7c94) | 11001835 | `0x1`, gas 500,000 | PASS — counter 3 → 4. Fourth test-owned proven account `qor1zmxm8fer4y4404gkygp88qx4hnf4wyxmgf3p8e` (`0x16cdb3a723a92b57d51622027380d5bcd35710db`). `Upgraded` + `RecordSigned` events on the receipt. Receipt gas is the 50% Diana floor (see row 8). |
| 11 | `recordWithSignature(fifth proven)` — self-submitted (relayer window exhausted) | [`0x41269d295b6be14c74d1825e8ca4af9978c8c61e4b5713ce213c874980884274`](https://explore.qore.network/tx/0x41269d295b6be14c74d1825e8ca4af9978c8c61e4b5713ce213c874980884274) | 11015100 | `0x1`, gas 500,000 | PASS — counter 4 → 5. Fifth test-owned proven account `qor1rwv7umrnwcx7fjygjfyejhe585mvcy5k2jls8v` (`0x1b99ee6c73760de4c8889249995f343d36cc1296`); the account opened its own registry-scoped EVM window and submitted the same signed record the relayer would have (4,627-byte ML-DSA-87 signature, `verifyRecord` pre-flight `true`). Receipt gas is the 50% Diana floor (see row 8). |
| 12 | `recordWithSignature(sixth proven)` — self-submitted | [`0xe198b3cf14b801142d48cb577515582119803bb243ac331bbc0933e7417bcf65`](https://explore.qore.network/tx/0xe198b3cf14b801142d48cb577515582119803bb243ac331bbc0933e7417bcf65) | 11015145 | `0x1`, gas 500,000 | PASS — counter 5 → 6. Sixth test-owned proven account `qor1zk805kh5yg864nd99cldwtke3vsn8u62g4zaez` (`0x158efa5af4220faacda52e3ed72ed98b2133f34a`). Same self-submit path as row 11. |
| 13 | `recordWithSignature(seventh proven)` — self-submitted | [`0xad11dab7e1e41185575c5c1ca9429bbd69af00e43fee2aba47e8f01934958e62`](https://explore.qore.network/tx/0xad11dab7e1e41185575c5c1ca9429bbd69af00e43fee2aba47e8f01934958e62) | 11015245 | `0x1`, gas 403,207 | PASS — counter 6 → 7. Seventh test-owned proven account `qor15nwenut8seaalcudu666gu3epw74a0x8praz3z` (`0xa4dd99f167867bdfe38de6b5a472390bbd5ebcc7`). First record submitted with a 600,000 gas limit: the 1,000,000-limit attempt was rejected by the node because limit × fee cap (150,000 uqor) exceeded the account's 130,000-uqor balance — and the receipt's 403,207 gas is the true execution cost, below the 500,000 Diana floor that masked it on rows 8–12. |
| 14 | `recordWithSignature(eighth proven)` via the relayer — first record after the window reopening | [`0xe5ccb40db9fae0dd6263ff8ba1a43f929379c14a20fbd5d8bb97ab6f631359ee`](https://explore.qore.network/tx/0xe5ccb40db9fae0dd6263ff8ba1a43f929379c14a20fbd5d8bb97ab6f631359ee) | 11016596 | `0x1`, gas 500,000 | PASS — counter 7 → 8. Eighth test-owned proven account `qor16vmuyk06r59v3mhevlppak032sfrlsyjl948sg` (`0xd337c259fa1d0ac8eef967c21ed9f154123fc092`); relayer POST returned 200 + this txHash, receipt from the relayer key `0xB9c49f02…` to the registry, gas price 112.5 gwei. Fund 110,000 uqor from the testkey test wallet (tx `31DC9F7C…`), register `6A1268C5…`, rotate `4B062FEF…` — full steps in `docs/EVIDENCE.md` §F-2. Receipt gas is the 50% Diana floor (see row 8). |
| 15 | `record(ninth proven)` via the relayer — **first unsigned record, live click-through of the stale-signer escape hatch** | [`0x2cd87f2a432a5fd7f7132f013aa2a8f3dddce01291aebb527ad60e4fea869db4`](https://explore.qore.network/tx/0x2cd87f2a432a5fd7f7132f013aa2a8f3dddce01291aebb527ad60e4fea869db4) | 11019745 | `0x1`, gas 250,000 | PASS — counter 8 → 9. R2 simulated outside-user wallet `qor1aczdc7vxfqpp0jl95xk6xqpufj0hvwjfzfcu0f` (`0xee04dc7986480217cbe5a1ada3003c4c9f763a49`), rotated in QoreX 29 Nov 2026 (rotation tx `11259680A9FB969D0073F00B3F89FEA7E3C51296686C5937567673DFD2C14686`, height 10986192): the signed attempt failed live with the exact stale-signer error, zero relay POSTs (client gate), then "Record without a signature instead" → `POST /record-unsigned` 200 + this txHash, from the relayer key `0xB9c49f02…`, 1 log (`Upgraded`). Full steps in `docs/EVIDENCE.md` §F-3. |
| 16 | `record(tenth proven)` via the relayer — unsigned record | [`0xc717b975360b6c9050fa3c15477334051d4226092b02c830607157976d18b3ed`](https://explore.qore.network/tx/0xc717b975360b6c9050fa3c15477334051d4226092b02c830607157976d18b3ed) | 11106688 | `0x1`, gas 250,000 | PASS — counter 9 → 10. Tenth test-owned proven account `qor1x9h05upvd35v0pus68rx2dg3h4auc9772nry9j` (`0x316Efa702C6c68C78790D1c6653511Bd7bcC17de`), rotated live by the CLI first (Cosmos rotation tx `DB876E0EF4CFC4BE7CB51E8198C3EF651B20325E326D1CE91ED66B9E6F461041`, height 11099435, code 0) and recorded unsigned via the relayer — `record(address)` selector `0x3465d6d5`, 1 log (`Upgraded`). Full steps in `docs/EVIDENCE.md` (live-state note, 1 Dec 2026). |

Both newer accounts were re-recorded once afterwards (third:
[`0x471ac29d413824e83ddb601255e69932c10ac3130e1900d0af7b8288ef63a9de`](https://explore.qore.network/tx/0x471ac29d413824e83ddb601255e69932c10ac3130e1900d0af7b8288ef63a9de),
block 10991796; fourth:
[`0x72f33d5ebb3cc8aedda0cab2d9db70075f2b4c22e6f764882f8ea6b9917d6953`](https://explore.qore.network/tx/0x72f33d5ebb3cc8aedda0cab2d9db70075f2b4c22e6f764882f8ea6b9917d6953),
block 11001866 — both status `0x1`, both `Upgraded` + `RecordSigned`); the
counter counts distinct accounts, so it stayed 4 — the same replay property
as row 7.

One failed attempt, recorded honestly: the first `record(proven)` tx
[`0x8f81fa5233aad135aef20c6e04772c95fdb2170dbaa6a671be17a336c1720160`](https://explore.qore.network/tx/0x8f81fa5233aad135aef20c6e04772c95fdb2170dbaa6a671be17a336c1720160)
(block 10941395) reverted out of gas — the gas estimator returned 53,000
against a true cost of 126,060. The contract logic was fine (`eth_call`
of the same call succeeds). Fix: estimate with raw `eth_estimateGas` and
pad 1.5×. Full record: [`docs/EVIDENCE.md`](docs/EVIDENCE.md).

One proven account could **not** be recorded, and the reason is a real
finding: a test account (`qor1tz79pkdnjcuecny4daan47evldcdrd44v5jzmn`,
`0x00fa98944ebf227e06aae9c02d3308e5c1439a01`) was registered and rotated
(rotation tx
[`B832E3C555F3CE8DEA66668F55D9160A7126569E9EA98A551E65C8AC4C271413`](https://explore.qore.network/tx/B832E3C555F3CE8DEA66668F55D9160A7126569E9EA98A551E65C8AC4C271413),
`possessionProven=true`) but the registry's `statusOf` for its EVM
address is empty: the account was derived coin-118, whose bech32 is not
the bech32 of its EVM address, and the registry is keyed by EVM address.
Lesson, baked into the gap tooling (`cli/scripts/gap-new-accounts.mjs`):
recordable accounts must be eth-native (`qor` == bech32 of the EVM
address). The committed CLI `rekey upgrade` path used the same
coin-118-only derivation (`directSignerFromPrivateKey`) — it can rotate,
but the rotated account is not recordable by EVM address until it
derives eth-natively. **Fixed 30 Nov 2026** (`cli/src/derivation.ts`):
`rekey upgrade` now auto-detects the derivation from the old key file
and rotates eth-native accounts through `EthNativeSigner`, so a rotated
eth-native account stays recordable; coin-118 accounts still rotate via
the legacy lane but stay unrecordable — rotation cannot change the
classical key, so the `qor1tz79pk…` account itself remains unrecordable
(see the honesty table).

## How the PQC actually works

- **Reading the key** — `pqcKeyStatus(address)` is precompile
  `0x0000000000000000000000000000000000000a02`. It returns a 4-tuple
  `(bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)`.
  An inactive precompile answers success with empty data, so
  [`PqcStatus.read()`](contracts/src/PqcStatus.sol) checks the return
  length (≥ 160 bytes) before decoding. ML-DSA-87 is `algorithmId == 1`;
  its public key is **2,592 bytes**.
- **The gate** — an account counts as upgraded only when
  `registered && algorithmId == 1 && possessionProven && pubkey.length == 2592`
  ([`RekeyRegistry._requireProven()`](contracts/src/RekeyRegistry.sol)).
  A legacy key fails the third condition and can never be recorded.
- **The signed record** — `recordWithSignature(account, newKeyHash, signature)`
  rebuilds the record text
  `rekey:record|<0x address>|<0x keccak256(current pubkey)>` itself, then
  checks the signature over the QoreX-prefixed bytes
  `qorechain-msg-v1|qorechain-diana|` + record text with `pqcVerify`
  (precompile `0x...0a01`). The signature must be **4,627 bytes**
  (ML-DSA-87) by the account's *current* key, and `newKeyHash` must be
  keccak256 of that current key. `verifyRecord()` is the non-reverting
  pre-flight for the relayer and the page.
- **Replay** — replaying the same valid signature only re-records the
  same account: `_store()` increments `upgradeCount` only when
  `!upgraded[account]`, so the counter counts *distinct accounts* and a
  replay cannot inflate it. A signature for another account, another
  hash, or a stale key (after a second rotation) reverts. Proven in
  forge: `test_replayOfSameSignature_countsOnce` (two signed records,
  counter stays 1) and `test_staleHashAfterRotation_reverts`.
- **Signatures are real** — QoreX `signArbitrary` was verified live
  (day-1 probe A, 29 Nov 2026): a 4,627-byte ML-DSA-87 signature verified
  on chain with `pqcVerify = true`, tx
  [`B181F4AC85307AACD9699C1A3942A4A0961A599A24D03E9E4099D914AC46E51D`](https://explore.qore.network/tx/B181F4AC85307AACD9699C1A3942A4A0961A599A24D03E9E4099D914AC46E51D)
  (code 0, height 10957400, gas 167,782 — receipt re-read 29 Nov 2026).
  The record takes the `pq.signature` field (4,627 bytes), never the
  top-level 64-byte classical signature. A 64-byte-only answer (signing
  key with no registered ML-DSA-87 key) is refused with guidance.

## QCAI Stage 1 audit — 85/100 MEDIUM

Report:
[`QCAIA-1795976848027-09E00BBF`](https://dashboard.qorechain.io/audits/QCAIA-1795976848027-09E00BBF)
— audited as a flattened single file (the raw file imports
`PqcStatus.sol`). Per-finding first-hand review:
[`docs/AUDIT.md`](docs/AUDIT.md); report PDF:
[`docs/audit/stage-1-2026-11-29.pdf`](docs/audit/stage-1-2026-11-29.pdf)
(generated from the dashboard's public API data — see `docs/AUDIT.md`).
**0 Critical, 0 High, 1 Medium, 1 Low, 1 Info.**
"Quantum Safe: Not scored" on the report — expected on the EVM/Solidity
setting. Cost: 150 QOR.

> Verification note: the dashboard page is a JavaScript SPA — a plain
> fetch returns only its loading shell, so the score and findings below
> are cross-checked against the committed report copy
> [`docs/audit/stage-1-2026-11-29.json`](docs/audit/stage-1-2026-11-29.json)
> (audit id, score and counts all match). Re-open the dashboard link to
> re-confirm in a browser.

| Finding | Severity | Verdict (checked in code, not assumed) |
|---|---|---|
| ETH-001 "Unchecked External Calls" — `PqcStatus.read()/verify()` staticcall the precompiles with only a minimum-length check | MEDIUM | **False positive.** `read()` requires `ret.length >= 160` before `abi.decode` (which itself validates the encoding structure), and every caller validates all four fields. `verify()` requires `ret.length >= 32`. A changed or malformed precompile ABI makes the call **revert (fail closed)**, never misinterpreted. The precompile is chain code, not an attacker-controlled contract. No change. Full reasoning: [`docs/AUDIT.md`](docs/AUDIT.md). |
| ETH-002 "Potential Replay Attack Vector" — replaying a valid signature in `recordWithSignature()` | LOW | **By design, not a vulnerability.** A replay re-records the *same* account and the counter counts distinct accounts (`test_replayOfSameSignature_countsOnce`: two signed records → counter stays 1). Anyone can already call unsigned `record()` for any proven account — the signed path adds no new spam surface, and the submitter (relayer) pays the gas, not a victim. A stale-key replay reverts (`test_staleHashAfterRotation_reverts`). |
| ETH-003 "Missing ERC Standards Implementation" | INFO | **Not applicable.** The registry is not a token and implements no token interface; no ERC applies. |

## QCAI Stage 2 audit — 85/100 MEDIUM

Stage 2 (29 Nov 2026): **85/100 MEDIUM** (0 Critical, 0 High, 1 Medium, 1 Low, 1 Info) on the same unchanged source — the same three themes reworded, **0 real findings** (unrestricted `record()` by design, replay by design, ERC not applicable); report: <https://dashboard.qorechain.io/audits/QCAIA-1795980014741-B28EB2E9> (profile short ID #B2E9); authentic dashboard PDF: [`docs/audit/stage-2-2026-11-29.pdf`](docs/audit/stage-2-2026-11-29.pdf), per-finding verdicts: [`docs/AUDIT.md`](docs/AUDIT.md).

## Test results — re-run 1 Dec 2026 (this README round)

| Suite | Command | Result |
|---|---|---|
| Contracts | `cd contracts && forge test` | **46 passed, 0 failed** (4 suites: RekeyRegistry 15, Signed 15, PopGate 10, AttackSurface 6) |
| CLI | `cd cli && npm test` | **52 passed, 0 failed** (6 files) |
| Server (proxy + relayer) | `cd server && npm test` | **26 passed, 0 failed** (4 suites) |
| Web (vitest) | `cd web && npm test` | **128 passed, 0 failed** (9 files) |
| End-to-end | `cd web && npm run test:e2e` | **60 passed, 0 failed** (desktop 1280 + mobile 390, local preview build) |
| **Total** | | **312 passed, 0 failed** |

Note: the web suite has grown since the earlier 68-test count quoted in
older notes — 128 is the count from this run (was 123 on 30 Nov, 102 in
the 29 Nov round; the tabbed /app rebuild added the tab tests). The CLI
count (52) is unchanged since the 30 Nov derivation-fix round; the
server count (26) is up from 21 on 30 Nov. All four unit suites were
re-run 1 Dec 2026 for this README round (forge 46/46, web 128/128, CLI
52/52, server 26/26); the CLI suite was re-run 2 Dec 2026 after the
npm-rename commits and still passes 52/52. The end-to-end count (60) is
carried from the 30 Nov round and was not re-run in this round.

## Honesty table — what is live, what is recorded, what is not

| Claim | Label | Evidence |
|---|---|---|
| Registry v2 + PopGate deployed, counter = 10 | LIVE | Re-read live 2 Dec 2026 — `node scripts/verify-readme.mjs` passed all checks; proof tile reads 10 live at head 11,127,632 (tables above) |
| All tx hashes, blocks, gas in the proof tables | RECORDED | Receipts re-read from `eth_getTransactionReceipt` / Cosmos REST 29 Nov 2026 |
| Rotation tx, new 2,592-byte key | RECORDED | Cosmos tx code 0, height 10940416; key bytes in `web/src/data/provenKey.ts` |
| QCAI 85/100, 0C/0H/1M/1L/1I | RECORDED | Dashboard report + committed JSON copy (see verification note) |
| QCAI Stage 2 85/100, 0 real findings | RECORDED | Same unchanged source, 29 Nov 2026 — [report](https://dashboard.qorechain.io/audits/QCAIA-1795980014741-B28EB2E9) (profile short ID #B2E9), authentic dashboard PDF in `docs/audit/stage-2-2026-11-29.pdf`, verdicts in `docs/AUDIT.md` |
| Harsh QA defects, 29 Nov 2026 (VM) | FIXED — 20/20, LIVE | All 20 defects fixed in the round and live on Vercel (fix commits `471035b`, `12b6ec6`, `6308351`, `8b9f446`, `ecda273` — #1–#20, every one named). Suites re-run 29 Nov 2026: forge 46/46, web 102/102, CLI 38/38, server 21/21. Re-run 1 Dec 2026: forge 46/46, web 128/128, CLI 52/52, server 26/26 — see the test table. Full report: `~/workspace/qorechain-friend/harsh-qa-vm-2026-11-29-rekey.md` (outside this repo). |
| signArbitrary 4,627-byte sig, on-chain `pqcVerify = true` | RECORDED | Probe A, 29 Nov 2026, tx `B181F4AC8…` (receipt re-read: code 0, height 10957400) |
| "17 of 190" legacy sample | RECORDED (sample) | One walk of recent signers, 28 Nov 2026 — a sample, not a census. Method reproducible: `node scripts/census-walk.mjs`, output [`docs/census-output.json`](docs/census-output.json) (re-run 1 Dec 2026: 1 of 190 legacy, blocks 11078137–11098796). The 28 Nov address list was never committed, so that exact set cannot be re-derived. |
| Counter / status shown on the site when the chain is unreachable | SNAPSHOT | Committed `snapshot.json` fallback, always labelled "Recorded snapshot", never shown as live |
| No real outside user has rotated yet | NOT YET | The only rotated accounts are ten team test accounts. Counter 10 = ten team test accounts, not a user count. |
| Record relayer can submit a signed record | PAUSED — window expired | The relayer submits only while its deployer EVM window is live. Window reopened 1 Dec 2026 ~23:12 EET (tx `0844DB1E…`, expiry height 11123802); the tenth record went through it (row 16, tx [`0xc717b975360b6c9050fa3c15477334051d4226092b02c830607157976d18b3ed`](https://explore.qore.network/tx/0xc717b975360b6c9050fa3c15477334051d4226092b02c830607157976d18b3ed), block 11106688, counter 9 → 10). REST read 2 Dec 2026 ~06:50 EET: `live=false`, 2/50 txs used, head ~11,127,663 — expired. Reopen from QoreX's EVM-window screen; `/health` stays 200. |
| A proven account derived coin-118 is recordable | NO — lesson learned | One proven account (`qor1tz79pk…`, rotation tx `B832E3C5…`) has an empty `statusOf`: coin-118 bech32 ≠ bech32 of its EVM address, and the registry is keyed by EVM address. Recordable accounts must be eth-native. The CLI `rekey upgrade` path used the same coin-118-only derivation — **fixed 30 Nov 2026** (`cli/src/derivation.ts`): it now auto-detects the derivation and rotates eth-native accounts through `EthNativeSigner` (recordable); coin-118 accounts still rotate via the legacy lane but stay unrecordable, because rotation cannot change the classical key. The `qor1tz79pk…` account itself remains unrecordable. See the note under the proof tables. |
| QoreX's own "Rotate post-quantum key" screen exists | CONFIRMED (clicked through) | QoreX's home menu lists a "Rotate post-quantum key" button — captured in the outside-user sim, `~/workspace/qorechain-friend/outside-sim/shots/r2-home-before-switch.png` (R2 wallet, 29 Nov 2026; see also `~/workspace/qorechain-friend/outside-user-sim-rekey-2026-11-29.md` §6). The button has since been clicked through end to end in the same sim (29 Nov 2026 ~21:35 EET): the rotate screen requires a second tap ("Tap again to rotate the key"), then broadcasts the rotation — R2 rotation tx `11259680A9FB969D0073F00B3F89FEA7E3C51296686C5937567673DFD2C14686`, height 10986192, on-chain key changed, still possessionProven=true (see `docs/EVIDENCE.md`). |
| Clean install of the CLI from npm | NOT YET | The npm name is `rekey-cli` (renamed from `@qorechain/rekey-cli` 2 Dec 2026 — the `@qorechain` org belongs to the QoreChain team). Publish attempted 2 Dec 2026: account `devmo` returns 403 `policy_denied` — npm is restricting tokens that bypass 2FA from direct publishing. Needs a granular token with publish access or an OTP publish. Local install: `cd cli && npm install && npm run build`. |
| End-to-end signed record via relayer for a team-owned proven account | RECORDED | First signed record via relayer: tx [`0xb593fc1f3bf79674bb81c0cdcdd6bfcbbc7273c895ab87c150b5eefed99ec11d`](https://explore.qore.network/tx/0xb593fc1f3bf79674bb81c0cdcdd6bfcbbc7273c895ab87c150b5eefed99ec11d), block 10986086, counter 1 → 2 (proof tables row 8 + `docs/EVIDENCE.md`). Honest scope: the signature was produced with the account's own ML-DSA-87 key via the CLI crypto library over the exact bytes QoreX `signArbitrary` signs. The browser QoreX click-through of the same flow is now proven as well (row 9, R3, 30 Nov 2026). Latest: eighth record via the relayer 30 Nov 2026, tx [`0xe5ccb40db9fae0dd6263ff8ba1a43f929379c14a20fbd5d8bb97ab6f631359ee`](https://explore.qore.network/tx/0xe5ccb40db9fae0dd6263ff8ba1a43f929379c14a20fbd5d8bb97ab6f631359ee), block 11016596, counter 7 → 8 (row 14). |
| `forge`/`npm`/`playwright` counts above | RE-RUN 1 Dec 2026 | This README round, commands in the table |

## The one rule: a web page must never rotate a key

Rotation is dual-signed (old + new key) and hybrid-signed by the old key,
and the chain refuses rotation through authz — so no website, agent or
delegate can rotate for the owner. The rotation runs from QoreX's key
screen or the local companion CLI. The web app is the status, proof and
upgrade-registry layer only. It never sees a secret and has no key input
field anywhere.

> **Warning — rotation has side effects.** Rotation **closes any open EVM
> window and deletes any EIP-7702 consent**. Re-open the window and
> re-grant consent afterwards. The address itself does not change. The
> upgrade screen says this, and `/app` shows the account's live EVM
> window and 7702 consent state before you rotate.
>
> **Warning — a lost old key cannot be upgraded.** If the old key is
> lost, there is no rotation path: the old key must sign. Say so to
> users; the legacy demo account is deliberately kept unrotated for
> exactly this reason.

## Threat model

| Threat | How Rekey answers it |
|---|---|
| A website rotates your key for you | Impossible by construction: rotation needs the old key's signature; the page never holds a key and QoreX refuses key management from websites. |
| Someone records an upgrade they did not earn | The registry reads `pqcKeyStatus` itself. `record()` reverts for unproven keys; the caller cannot fake the precompile's answer. |
| A relayer forges a signed record | It cannot: `recordWithSignature` verifies the 4,627-byte ML-DSA-87 signature on chain against the account's current key. A relayer can censor (refuse to submit) but never forge. The relayer's key lives in Render env only, never in the repo/page/logs. |
| Replay inflates the counter | The counter counts distinct accounts; replays re-record the same account only (forge-proven, see above). |
| A stale signature after a second rotation | Reverts: `newKeyHash` must equal keccak256 of the *current* key. |
| A signature for another account / another message | Reverts: the contract rebuilds the exact record text and prefix itself; any other bytes fail `pqcVerify`. |
| The registry is tricked by a fake precompile answer | The precompiles are chain code at fixed addresses (`0x…0a01`, `0x…0a02`); `read()` rejects short/empty returns. (QCAI ETH-001 notes the validation could be stricter — see the audit table.) |
| The deployer key is the demo's legacy key | Known and deliberate: the legacy account is the demo's refusal case. Rotating it would destroy the demo. It holds testnet funds only. |
| The web app shows a stale number as live | Every number is tagged LIVE / RECORDED / SNAPSHOT. When a live read fails the page shows the snapshot value labelled "Recorded snapshot", never as live and never as a bare "—". |

## What Rekey does not do

- It does not rotate keys from the browser, and never will.
- It does not recover a lost old key, and does not hold or escrow any key.
- It does not count users — `upgradeCount` counts distinct *accounts*
  recorded, currently ten team test accounts.
- It does not audit other projects' keys, and it does not claim mainnet
  status. Diana testnet only.
- It does not promise the QoreX rotate screen works in every QoreX build
  (it was clicked through once in the outside-user sim — see above) or
  that the CLI is published on npm (it is not — yet).
- It does not hide failures: the out-of-gas first record attempt and the
  open items above are part of the record.

## Screenshots

Captured 2 Dec 2026 ~06:47 EET from the **live site at capture time**
(`https://rekey-app.vercel.app`) — no wallet connected, no transaction
approved. The /app is tabbed now (Overview / Check a key / Rotate / Proof
/ Questions); each tile is a tight crop of its tab, captured with live
gates — the registry counter reads LIVE from RekeyRegistry on chain
(**10 accounts upgraded**, latest block 11,127,632 at capture) and the
sample-account check reads LIVE from evm-testnet (block 11,127,610).
Re-capture: `node web/shot-tiles.mjs` (VM Chrome over CDP, viewport
1440x900, tight element crops per tab, with live gates that fail the run
if a read falls back to the snapshot).

| Screenshot | What it proves |
|---|---|
| ![Landing hero](docs/screenshots/tile-hero.webp) | Landing hero — the rotation diagram: the recorded rotation tx `322794CE…` at height 10,940,416, gate closed until rotation. |
| ![Check the sample account](docs/screenshots/tile-check.webp) | Sample account checked live — ML-DSA-87 key, 2,592 bytes, `possessionProven=true`, PopGate accepts, block 11,127,610, no wallet connected. |
| ![How to rotate](docs/screenshots/tile-rotate.webp) | How to rotate — in QoreX or the local CLI; the page never asks for a secret and never rotates from the browser. |
| ![Proof on chain](docs/screenshots/tile-proof.webp) | Proof on chain — registry counter reads **10 accounts upgraded LIVE** (latest block 11,127,632), 17 of 190 legacy keys in the recorded sample. |

## Layout

- `contracts/` — `RekeyRegistry.sol` (record + signed record),
  `PopGate.sol` (demo gate), `PqcStatus.sol` (precompile readers).
- `web/` — landing, `/app`, `/check/:address`, RecordPanel. Never sees a
  secret.
- `cli/` — local companion CLI that holds the old key on the user's own
  device and performs the rotation. See [`cli/README.md`](cli/README.md).
  Install: from the repo — `cd cli && npm install && npm run build` (NOT PUBLISHED on npm yet — package renamed to unscoped `rekey-cli` 2 Dec 2026; publish blocked, see the honesty table).
- `server/` — tiny read-only GET proxy so the browser can read REST/RPC
  endpoints that send no CORS headers, plus the separate POST-only record
  relayer. See [`server/README.md`](server/README.md) and
  [`server/RELAYER.md`](server/RELAYER.md).
- `docs/` — [`EVIDENCE.md`](docs/EVIDENCE.md) (full live-test record),
  [`REDTEAM.md`](docs/REDTEAM.md) (red-team report: 16 attacks attempted,
  0 exploitable findings, 3 operational findings),
  [`PART_B.md`](docs/PART_B.md) (signed-record delivery note),
  [`PROBES.md`](docs/PROBES.md), [`audit/`](docs/audit/) (QCAI report),
  [`diagrams/`](docs/diagrams/) (hero + architecture SVGs),
  [`screenshots/`](docs/screenshots/) (captures above).
- `scripts/verify-readme.mjs` — re-checks every claim in this README.
- `scripts/census-walk.mjs` — re-runs the legacy-key sample walk from
  chain (newest-first distinct signers, `statusOf` per signer); output
  in [`docs/census-output.json`](docs/census-output.json).

## Verification — how every number above was checked

**Last verification: 2 Dec 2026 ~06:47 EET — `node scripts/verify-readme.mjs` passed all checks against chain + live services (counter 10, receipts, relayer/proxy `/health`, live site, QCAI 85/100).**
Re-run the check any time with:

```sh
node scripts/verify-readme.mjs
```

The script re-reads from chain and live services: deployed bytecode
lengths, `upgradeCount`, both accounts' `statusOf` tuples,
`PopGate.isProven`, the deploy/record receipts (status, block, gas), the
rotation tx via Cosmos REST, `/health` of the relayer and the proxy, HTTP
200 of the live site, the QCAI report page and the explorer links — and
it fails (exit 1) if any address, counter, receipt or link in this README
has drifted, or if a claimed identifier is missing from the README. The
QCAI score itself is pinned against the committed audit JSON (the
dashboard is a JS SPA whose plain fetch returns only a loading shell).

**Always-updated rule:** any redeploy, relayer change or fix that moves a
number in this README must update the README **in the same commit**, and
`node scripts/verify-readme.mjs` must pass before that commit lands.
