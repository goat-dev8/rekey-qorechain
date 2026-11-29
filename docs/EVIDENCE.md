# Rekey — live deployment evidence (Diana testnet)

Status: DEPLOYED + LIVE-TESTED (29 Nov 2026). Testnet only:
`qorechain-diana`, EVM chain id 9800. Nothing here claims mainnet status.

Labels: LIVE = read now from chain · RECORDED = a tx we made, with hash ·
ILLUSTRATION = anything else.

How to check any hash below: open the explorer link (it resolves to the
right Transaction page), and cross-check the same hash with
`eth_getTransactionReceipt` on `https://evm-testnet.qore.host` (EVM txs) or
`GET /cosmos/tx/v1beta1/txs/{hash}` on `https://api-testnet.qore.host`
(Cosmos txs). The explorer is a Next.js SPA: its page shell loads, the tx
details render client-side, so a plain text fetch of the page shows only
the shell — the numbers below were verified against the RPC/REST receipts,
not against the rendered explorer UI. Cosmos height at verification:
10,941,705; EVM block 10,941,737.

## Deployed contracts (LIVE, RECORDED)

Deployer: `0xB9c49f02fBcFaD4390A255F5647410e2E38d0D48`
(`qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz`, the seed-derived eth-native
test account; it holds the faucet funds, 71.59 QOR, and its PQC key was
already registered legacy — see `docs/PROBES.md` P0.5). Gas price for all
EVM txs: 112.5 gwei (`eth_gasPrice`). EVM window opened for the deployer
before deploying: `MsgOpenEVMWindow`, 17,280 blocks, 50 txs, 1,200,000 uqor
cap — tx
[`5AE90BFA155C974059B2CD5CDE15F37EA8B6E424043421C3AB3ED45AE8AAA580`](https://explore.qore.network/tx/5AE90BFA155C974059B2CD5CDE15F37EA8B6E424043421C3AB3ED45AE8AAA580),
code 0, height 10941311, gas 187,115.

| Contract | Address | Deploy tx | Block | Gas used |
|---|---|---|---|---|
| RekeyRegistry (v2, redeploy 29 Nov 2026 — v1 `0x0501e1b9…` had no `recordWithSignature`) | [`0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd`](https://explore.qore.network/address/0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd) | [`0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812`](https://explore.qore.network/tx/0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812) | 10955915 | 906,669 |
| PopGate | [`0x19632c1e3da259e19f049ed6a5090f40d7f4e797`](https://explore.qore.network/address/0x19632c1e3da259e19f049ed6a5090f40d7f4e797) | [`0xdd87acead39907078e6a0cc1f28a6619dfdb627668bb549d419b31ed10daae5d`](https://explore.qore.network/tx/0xdd87acead39907078e6a0cc1f28a6619dfdb627668bb549d419b31ed10daae5d) | 10941351 | 364,390 |

`eth_getCode` (LIVE): RekeyRegistry v2 non-empty (7,894 hex chars = 3,947
bytes, byte-identical to the fresh forge build), PopGate non-empty (2,878
hex chars). Both deploy receipts verified status `0x1`.

## Redeploy v2 (29 Nov 2026) — live probes on the new registry

The v1 registry (`0x0501e1b9…`, 1,716 bytes) had no `recordWithSignature` /
`recordData` / `verifyRecord` (selector `0x50479de1` absent). v2 deployed
from the current source by `cli/scripts/redeploy-registry.mjs`, deployer
`0xB9c49f02fBcFaD4390A255F5647410e2E38d0D48`:

- Deploy tx [`0x63a37cb3…`](https://explore.qore.network/tx/0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812), block 10955915, gas 906,669. Live code byte-identical to the fresh forge build.
- `record(legacy)` eth_call reverts ("The key was registered without a proof of possession") and the real tx [`0xd05b70cb…`](https://explore.qore.network/tx/0xd05b70cbc40f1b50570080cd42488310bca41611181e6ef4e418c4dac6a34d90) (block 10955917) has status reverted; counter stays 0.
- `verifyRecord(proven, correctHash, badSig)` = false; `recordWithSignature(badSig)` eth_call reverts ("new key did not sign the record").
- `record(proven)` tx [`0x2f629da4…`](https://explore.qore.network/tx/0x2f629da4060985d9a0e81c919b2b24905ca1c7e9b2b3871816b5f8aaa947533c) (block 10955920, gas 126,221) status success; counter 0 → 1, `upgraded(proven)` = true, stored `pubkeyHash` = keccak256 of the current proven key.

## Accounts in the live tests

- Legacy (unproven): `qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz`,
  EVM `0xB9c49f02fBcFaD4390A255F5647410e2E38d0D48` — registered ML-DSA-87,
  `possessionProven=false`. Also the deployer.
- Proven (rotated): `qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu`,
  EVM `0x4fd1348f5156eb49bd5d4511765317677e3795cc` — registered legacy, then
  rotated to a fresh key. Rotation tx (prior work, 29 Nov 2026)
  [`322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D`](https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D),
  code 0, height 10940416, gas 437,189; legacy registration
  [`B639A1097716D2368F67EC3357C1C6A9072DE3F8FF2120DAC80EE9A303F9AF70`](https://explore.qore.network/tx/B639A1097716D2368F67EC3357C1C6A9072DE3F8FF2120DAC80EE9A303F9AF70)
  (height 10940395, gas 229,339), funded by
  [`F8A72E11B0903334050EB18D2BE4D3522F791B153EBB6AFE5BD5FC0F1603E78F`](https://explore.qore.network/tx/F8A72E11B0903334050EB18D2BE4D3522F791B153EBB6AFE5BD5FC0F1603E78F)
  (height 10940392, gas 201,021). `statusOf(proven)` on chain at record
  time: `registered=true, algorithmId=1, pubkey 2592 bytes,
  possessionProven=true`.

## Live test results (RECORDED, 29 Nov 2026)

All EVM txs sent from the deployer at 112.5 gwei, type legacy (EIP-155).

| # | Test | Expected | Result |
|---|---|---|---|
| 1 | `record(legacy)` via `eth_call` | Revert `The key was registered without a proof of possession` | PASS — reverted with exactly that reason |
| 2 | `record(legacy)` as a real tx | Revert, counter stays 0 | PASS — tx [`0xf6e2ddb1c702ecea615acd8b576daf746f9fc715b94d7d98553d99ef99e0cf87`](https://explore.qore.network/tx/0xf6e2ddb1c702ecea615acd8b576daf746f9fc715b94d7d98553d99ef99e0cf87), status reverted, block 10941353, gas 34,778; `upgradeCount` still 0 |
| 3 | `record(proven)` as a real tx | Success, counter 0 → 1 | PASS — tx [`0x8e1217a3f6a1da6f9d21807fdee9dbe38c50f963f18531e35eef2627df880c7d`](https://explore.qore.network/tx/0x8e1217a3f6a1da6f9d21807fdee9dbe38c50f963f18531e35eef2627df880c7d), status success, block 10941431, gas 126,060; `upgradeCount` = 1, `upgraded(proven)` = true, `Upgraded` event emitted (account `0x4fd1…`, pubkeyHash `0x5f91ee56…`) |
| 4 | `PopGate.requireProven(legacy)` via `eth_call` | Revert with the exact reason | PASS — reverted `The key was registered without a proof of possession` |
| 5 | `PopGate.requireProven(legacy)` as a real tx | Revert | PASS — tx [`0x9fcbb451b727e5ad7060dd3bc3be48252511361aed41c64c5e0f2431ee7e6873`](https://explore.qore.network/tx/0x9fcbb451b727e5ad7060dd3bc3be48252511361aed41c64c5e0f2431ee7e6873), status reverted, block 10941447, gas 100,000 (receipt gas is floored at 50% of the 200,000 limit on Diana); `isProven(legacy)` = false |
| 6 | `PopGate.requireProven(proven)` via `eth_call` + real tx | Pass | PASS — `eth_call` no revert; tx [`0x45cb0b5c5fad4cfe6ce3d78518f96714aae94c7e5e9b58861998c414b4ad9133`](https://explore.qore.network/tx/0x45cb0b5c5fad4cfe6ce3d78518f96714aae94c7e5e9b58861998c414b4ad9133), status success, block 10941449, gas 34,712; `isProven(proven)` = true |
| 7 | Re-record proven after a second rotation (P0.4) | Counter stays 1, stored key hash updates to the current key | PASS — tx [`0x34f537f15b7c8116f4fc81027853a851808c3adeef0d7c79b34fad288db34b87`](https://explore.qore.network/tx/0x34f537f15b7c8116f4fc81027853a851808c3adeef0d7c79b34fad288db34b87), status success, block 10941651, gas 49,432; `upgradeCount` = 1, stored `pubkeyHash` = `0x16c2046fa9808b122168434b11e3497ff28365ba68062d36577ff8e9791de8bd` (matches the live key after rotation #2) |

## One failed attempt, recorded honestly (RECORDED)

The first `record(proven)` tx
[`0x8f81fa5233aad135aef20c6e04772c95fdb2170dbaa6a671be17a336c1720160`](https://explore.qore.network/tx/0x8f81fa5233aad135aef20c6e04772c95fdb2170dbaa6a671be17a336c1720160)
(block 10941395) reverted with gasUsed == gas limit (63,600): OUT OF GAS.
Cause: the client's gas estimator returned 53,000 while the true cost is
126,060 (precompile read + SSTOREs). The contract logic was fine —
`eth_call` of the same call succeeds. Fix: estimate with raw
`eth_estimateGas` and pad 1.5x (used for every tx after that, including
the successful retry in test 3). Lesson recorded in
`cli/scripts/stage3-deploy-verify.mjs`.

## Funding note (RECORDED)

The deployer's seed account holds the faucet funds; the throwaway's
remaining 1,910,000 uqor was partially reclaimed (1,500,000 uqor) to the
coin-118 derivation of the same seed
(`qor1lx7d8zz9dqe9gypag5ff6ku3695n78f6lrzqng`) — tx
[`7C28511E3D9345AC5DBDCA3F39CD66FC14E3DA48FE07C5488E0941D5C3799139`](https://explore.qore.network/tx/7C28511E3D9345AC5DBDCA3F39CD66FC14E3DA48FE07C5488E0941D5C3799139),
code 0, height 10941260, gas 180,873 — before it was realised that
account is the empty coin-118 derivation, not the funded eth-native one.
That 1.5 QOR is parked there, not lost: it is recoverable by registering
a PQC key for that derivation and sending it back. It was not needed —
the eth-native deployer holds 71.59 QOR.

## Test suites run by hand (RECORDED, 29 Nov 2026)

- Contracts: `forge clean && forge test` — **25 passed, 0 failed,
  0 skipped** (15 RekeyRegistry + 10 PopGate, 2 suites).
- CLI: `npm test` (vitest) — **31 passed, 0 failed** (4 files).
- Proxy: `npm test` (node:test) — **10 passed, 0 failed** (4 suites),
  including the new X-Forwarded-For rate-limit test.

## What is NOT yet live

- No real outside user has rotated yet (Phase 6): the only rotated
  account is our own throwaway. The counter (1) is a real on-chain
  count of one throwaway account, not a user count.
- The deployer/legacy account (`qor1h8zf7…`) was deliberately NOT
  rotated: it is the demo's legacy account and its old key is the seed's
  key. Rotating it would destroy the legacy demo.
