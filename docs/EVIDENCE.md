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

## Signed record via the relayer — counter 1 → 2 (G1, 29 Nov 2026, 21:24 EET)

First `recordWithSignature` on registry v2 through the relayer, for a fresh
test-owned proven account (not the deployer, not the first throwaway).

Account: `qor15y0qs0prtnv4na0wqzqex6qemf7sfhn3jrz8u4`,
EVM `0xa11e083c235cd959f5ee0081936819da7d04de71`. Keys generated locally by
`cli/scripts/live-test.mjs` (random classical secp256k1 key + fresh
ML-DSA-87 keypair); key files lived in `/tmp` only, never committed, and
were deleted after the record. The account holds 910,000 uqor afterwards.

- Fund: 1 QOR (1,000,000 uqor) from the deployer
  `qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz` — tx
  [`8D6D7FEC40C0988F6403D976EEC73B105E2206F1068E8E656B9956F12C14637E`](https://explore.qore.network/tx/8D6D7FEC40C0988F6403D976EEC73B105E2206F1068E8E656B9956F12C14637E),
  height 10985986, code 0, gas 201,186. Small test funding from the
  deployer/relayer-key holder, as authorised; the deployer never signed the
  record itself.
- Register (legacy, no PoP): tx
  [`D9267EA6319248CF10D5278E8DE84E80D8F23ADB29C0569EA89F0FF69813BB6B`](https://explore.qore.network/tx/D9267EA6319248CF10D5278E8DE84E80D8F23ADB29C0569EA89F0FF69813BB6B),
  height 10985989, code 0, gas 229,309.
- Rotate (CLI `rekey upgrade --execute`): tx
  [`7B16F90A4D4103245735A44C68635F26E3A495BF40567E4A16960CD73A71F017`](https://explore.qore.network/tx/7B16F90A4D4103245735A44C68635F26E3A495BF40567E4A16960CD73A71F017),
  height 10986003, code 0, gas used 437,156, gas wanted 600,000, fee 60,000
  uqor = 0.06 QOR, timestamp 2026-11-29T19:22:28Z (all read from the Cosmos
  receipt). New key fingerprint `sha256…36544d57bad5e6b6`. `statusOf` after:
  `registered=true, algorithmId=1, pubkey 2592 bytes, possessionProven=true`
  (precompile + REST agree, EVM block 10986015). Re-derivation: the fee and
  gas limit are exactly `cli/src/constants.ts` ROTATE_FEE_UQOR (60000) and
  ROTATE_GAS_LIMIT (600000); the same numbers describe the first rotation
  in `web/src/config.ts` (ROTATION_TIME 2026-11-29T00:50:13Z, ROTATION_FEE
  0.06 QOR, ROTATION_GAS_USED 437189) — both re-checked against their
  receipts 29 Nov 2026, 21:29 EET (first rotation: timestamp
  2026-11-29T00:50:13Z, fee 60,000 uqor, gas 437,189/600,000; fee floor
  0.1 uqor/gas × 437,189 = 43,719 uqor ≤ 60,000 paid).
- Record text: `rekey:record|0xa11e083c235cd959f5ee0081936819da7d04de71|0x12bd338132a443dc56c4060a74b54d7b9c569f919105827ab08699f3135b7c89`
  (keccak256 of the current proven key). Signature: 4,627-byte ML-DSA-87,
  local `mldsa87.verify` = true, `verifyRecord` pre-flight (eth_call) =
  true. The signed bytes are exactly
  `qorechain-msg-v1|qorechain-diana|` + the record text — the same bytes
  QoreX `signArbitrary` signs.
- Relayer: `POST https://rekey-record-relayer.onrender.com/record` →
  200 `{"txHash":"0xb593fc1f3bf79674bb81c0cdcdd6bfcbbc7273c895ab87c150b5eefed99ec11d"}`.
  Record tx
  [`0xb593fc1f3bf79674bb81c0cdcdd6bfcbbc7273c895ab87c150b5eefed99ec11d`](https://explore.qore.network/tx/0xb593fc1f3bf79674bb81c0cdcdd6bfcbbc7273c895ab87c150b5eefed99ec11d),
  block 10986086, status 1, gas limit 1,000,000, gas used 500,000 (the
  Diana receipt floor — 50% of the limit, same quirk as the PopGate test
  in §Live test results), gas price 112.5 gwei, from the relayer key
  `0xB9c49f02fBcFaD4390A255F5647410e2E38d0D48`, to registry v2.
- After (head 10,986,095): `upgradeCount` **1 → 2**,
  `upgraded(new account)` = true, stored `pubkeyHash` =
  `0x12bd338132a443dc56c4060a74b54d7b9c569f919105827ab08699f3135b7c89`
  (matches keccak256 of the current key), `upgradedAt` = 1795980270.

Relayer-window incident, recorded honestly: the first POST returned 502 —
the relayer key's EVM window was dead (`found:true, live:false`,
opened 10966889, expiry 10966989, 1 tx, used 1/1, allowed target only the
Tillmark contract `0x52c2aea7f7ef598801f27d8b2f2ffefff9f5664e`): another
project's agent had opened a narrow 100-block / 1-tx window for the shared
deployer account, which replaced the relayer's window and then expired.
Fix: a new window for the relayer key, tx
[`95B665BF3C5543541287FA44A5945C72FC1C626FBC99D560BC46BFFD1B26AABC`](https://explore.qore.network/tx/95B665BF3C5543541287FA44A5945C72FC1C626FBC99D560BC46BFFD1B26AABC),
height 10986074, code 0, gas 189,642, fee 30,000 uqor — live, 50 txs,
`allowedTargets=[registry v2]`, expiry 11003354 (49 txs left after the
record). Opening the window authorises the relayer's own broadcast key to
call the registry; it is not a record signature, and the deployer never
signed the record text. Any agent that opens a narrow window on this
shared account breaks the relayer for everyone — the window must be
re-opened before a record if it is dead again.

Scope note (honest): the signature was produced with the account's own
ML-DSA-87 key through the CLI crypto library (`@qorechain/pqc`
`mldsa87.sign`), NOT by clicking in QoreX — no live-browser agent was
available for the QoreX `signArbitrary` click-through, and the rig-lock
protocol reserves the shared Chrome for one browser-driving agent at a
time. The chain cannot distinguish the two (same key, same bytes, same
contract check), so G1's on-chain proof is complete; the browser UI path
of the same flow is still untested and is a separate follow-up.

QoreX "Rotate post-quantum key" button (G3): the button EXISTS in QoreX's
home menu — captured in the outside-user sim screenshot
`~/workspace/qorechain-friend/outside-sim/shots/r2-home-before-switch.png`
(R2 wallet, 29 Nov 2026; see also
`~/workspace/qorechain-friend/outside-user-sim-rekey-2026-11-29.md` §6).
**Update 29 Nov 2026 ~21:35 EET (outside-user sim, SIMULATED — team-run
fresh wallet R2, not a real user): the button has now been clicked through
end to end.** The rotate screen explains the replacement, then requires a
second tap ("Tap again to rotate the key") — the first probe's single-click
scripts stalled on that confirm state; the two-click sequence works.
Rotation broadcast ("Signing (hybrid PQC) & broadcasting…") and confirmed
on chain: R2 rotation tx
[`11259680A9FB969D0073F00B3F89FEA7E3C51296686C5937567673DFD2C14686`](https://explore.qore.network/tx/11259680A9FB969D0073F00B3F89FEA7E3C51296686C5937567673DFD2C14686),
height 10986192, fee ≈ 85,020 uqor; the on-chain key changed (sha256
`0x162f47c4…` → `0x2ce42cbd…`), still possessionProven=true. A
post-rotation native send also succeeded (tx
[`C10AEA0E20027AB8007059CD49A0FC40ADB35B8B9A7ABF7522B5A6560A793885`](https://explore.qore.network/tx/C10AEA0E20027AB8007059CD49A0FC40ADB35B8B9A7ABF7522B5A6560A793885),
height 10986717, code 0) — rotation does not brick the wallet.

**Stale-signer finding (SIMULATED, same R2 run): after rotation, QoreX
`signArbitrary` keeps signing with the PRE-rotation key.** A fresh live
signature of the exact record text (4,627-byte ML-DSA-87, via the site's
RecordPanel on the new build `index-M7HEQZe-.js`) verifies off-chain
(`pqcVerify`) against the OLD key = true, against the NEW key = false;
on-chain `verifyRecord` (eth_call) = false while `statusOf` reads the NEW
key as registered/proven. The relayer therefore rightly refused the record
(`POST /record-relay/record` → 400 "the chain refuses this record…").
The stale signer survives wallet lock/unlock AND a full browser restart;
native transaction signing follows the rotation. Consequence: for a
rotated account the SIGNED record path cannot succeed from this wallet —
record BEFORE rotating, or the signer must be refreshed QoreX-side. This
is a QoreX-side finding, not a Rekey site/relayer/contract defect; the
unsigned `record()` path (proven key only) is unaffected. Full detail:
`~/workspace/qorechain-friend/outside-user-sim-2026-11-29.md` §1.1.

**Live-browser signed record (SIMULATED, R3 wallet, 29 Nov 2026 ~21:57 EET
— closes the open gap above):** fresh QoreX wallet R3
`qor1c42r4gh7ar9enn6xx2rnkye4rqgga9px8zcjtf` /
`0xc5543aa2fee8cb99cf4632873b133518108e9426` (profile
`cft-profile-outside-r3`, team-run simulation, NOT a real user), funded
+300,000 uqor from team test pass2-granter (tx
[`2EF7136A3B8A01D4A11F3823F30896E93B4BD8E87CECA9CE1076D54AFB05F957`](https://explore.qore.network/tx/2EF7136A3B8A01D4A11F3823F30896E93B4BD8E87CECA9CE1076D54AFB05F957),
height 10987264), first send (key registration) tx
[`DF4868A0BE4144F8C02DF1D3DFDFEFC648A041128483DD0C86E994954414B7B5`](https://explore.qore.network/tx/DF4868A0BE4144F8C02DF1D3DFDFEFC648A041128483DD0C86E994954414B7B5),
height 10987314, code 0. **No rotation before the record** (per the
stale-signer finding). Record text
`rekey:record|0xc5543aa2fee8cb99cf4632873b133518108e9426|0xa9583114a35b5144b6ca0b1fd4d9cbc692cd42a876e98210dac7d674a08b1b61`,
signed live in QoreX via the site's RecordPanel ("Sign the record with
QoreX") on build `index-M7HEQZe-.js`; `POST /record-relay/record` → **200
`{"txHash":"0x87300ad2e646d6110c99b8fe08a052bfe8847c1ee24816a5045f60bd7dceff27"}`**;
record tx
[`0x87300ad2e646d6110c99b8fe08a052bfe8847c1ee24816a5045f60bd7dceff27`](https://explore.qore.network/tx/0x87300ad2e646d6110c99b8fe08a052bfe8847c1ee24816a5045f60bd7dceff27),
block 10987410, status 1, from the relayer key
`0xB9c49f02fBcFaD4390A255F5647410e2E38d0D48`, gasUsed 500,000, `Upgraded` +
`RecordSigned` events (both topics confirmed on the receipt for account
`0xc5543aa2…`); `upgradeCount()` **2 → 3** (live eth_call). This is
the first signed record whose signature came from a live QoreX
`signArbitrary` click-through in the browser — the G1 1→2 signature was
CLI-produced crypto.

## Starter hybrid self-send — first proven starter tx (30 Nov 2026, RECORDED)

Live from the VM Chrome (`:9226`, QoreX, deployer
`qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz`): the starter
(`apps/starter`, vite on `http://localhost:5173`) → Connect QoreX →
"Send 0.01 QOR to myself" → approve in QoreX (sheet: `Send
(/cosmos.bank.v1beta1.MsgSend)`, 10000 uqor to self, fee 0.06 QOR, gas
400000, memo `rekey-starter hybrid self-send`).

- Tx
  [`3637F3A83F3D9C39E5D055B96456EFA92BDE26CFD8C108F4A1E2C80B7370F98C`](https://explore.qore.network/tx/3637F3A83F3D9C39E5D055B96456EFA92BDE26CFD8C108F4A1E2C80B7370F98C),
  height **11014030**, code **0**, `shield: shielded` (starter page +
  REST agree).
- Verified on chain (`GET /cosmos/tx/v1beta1/txs/<hash>`): `MsgSend`
  self → self, 10000 uqor, memo `rekey-starter hybrid self-send`, fee
  60,000 uqor, gas wanted 400,000 / used 188,939. The tx carries the
  `/qorechain.pqc.v1.PQCHybridSignature` extension, `algorithm_id: 1`,
  with a full ML-DSA-87 signature — the hybrid layer is on chain.
- Spend: **0.06 QOR fee only** (deployer 4,213,286,500 → 4,213,226,500
  uqor; the 0.01 QOR went to itself). This replaces the unverified v2
  claim of a starter tx (`15A545BB…` — no such tx exists on chain, REST
  returns `tx not found`); this hash came from this starter click.
  `upgradeCount()` still 4 — a self-send does not touch the registry.

### Signed-record proof for the deployer — BLOCKED, recorded exactly

Attempted the same day, after the send above. It cannot succeed for the
deployer account, at two independent gates — by design, not a defect in
the starter, the relayer, or QoreX:

1. **UI gate (live, first-hand):** the check page for the deployer
   (`rekey-app.vercel.app/check/0xB9c49f…`, block 11,014,055) reads
   `Possession proven: false — Not proven` and
   `Legacy key — registered without a proof of possession. PoP-gated apps
   refuse this account.` No RecordPanel renders (0 matches for
   `data-testid="record-panel"`, no "Sign the record with QoreX" button)
   — the panel renders only for a LIVE proven status (`StatusCheck.tsx`:
   `proven === true && source === 'live'`).
2. **Chain gate (live `eth_call`):** `verifyRecord(deployer,
   keccak256(current key) = 0xe9425352fad57b9e9e72345223b1bdb1a0ab5976077e343ee70179724794c27c,
   4627-byte dummy signature)` returns `false`. The contract
   short-circuits on `possessionProven == false`
   (`RekeyRegistry.verifyRecord`); `recordWithSignature` would revert with
   `The key was registered without a proof of possession`. No signature —
   QoreX or otherwise — can pass it while the key stays legacy.

The only unblock is rotating the deployer key in QoreX (which flips
`possessionProven`), and that was deliberately NOT done: the deployer is
the demo's legacy account ("Rotating it would destroy the legacy demo",
see "What is NOT yet live" below), and the earlier R2 finding says QoreX
`signArbitrary` keeps signing with the pre-rotation key after a rotation
anyway. A signed record for the deployer therefore needs a user decision
to rotate the deployer first. The signed-record path itself is proven
live for a proven account (R3 above: `upgradeCount()` 2 → 3, tx
`0x87300ad2…`). Relayer `/health` was live at the time of the attempt.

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
  accounts are our own eight throwaways. The counter (8) is a real
  on-chain count of eight throwaway accounts, not a user count
  (gap-closure round, 30 Nov 2026 — see below).
- The deployer/legacy account (`qor1h8zf7…`) was deliberately NOT
  rotated: it is the demo's legacy account and its old key is the seed's
  key. Rotating it would destroy the legacy demo.

## Gap-closure round (RECORDED, 30 Nov 2026)

Registry counter **4 → 7**: three more proven accounts recorded, all
self-submitted (the relayer could not broadcast — see F-1 below).
Tooling: `cli/scripts/gap-new-accounts.mjs` (eth-native account →
fund → legacy register → rotate → record attempt),
`cli/scripts/gap-self-record.mjs` (registry-scoped window → preflight
→ viem self-submit → verify `upgradeCount()`). Key material lives
outside the repo in `~/workspace/qorechain-friend/rekey-gap-keys/`
(0600, never committed). No env seed was used for any signature;
funding came only from test wallets.

| Account | qor / EVM | Fund tx | Register tx | Rotate tx | Record tx (block, gas) | Counter |
|---|---|---|---|---|---|---|
| 5th | `qor1rwv7umrnwcx7fjygjfyejhe585mvcy5k2jls8v` / `0x1b99ee6c73760de4c8889249995f343d36cc1296` | `ABE8F677…` (400,000 uqor, from testkey) | `796BC4F4…` | `5379179B…` | `0x41269d29…` (11015100, 500,000) | 4 → 5 |
| 6th | `qor1zk805kh5yg864nd99cldwtke3vsn8u62g4zaez` / `0x158efa5af4220faacda52e3ed72ed98b2133f34a` | `3E9FF250…` (400,000 uqor, from testkey) | `899AEAD0…` | `9528109A…` | `0xe198b3cf…` (11015145, 500,000) | 5 → 6 |
| 7th | `qor15nwenut8seaalcudu666gu3epw74a0x8praz3z` / `0xa4dd99f167867bdfe38de6b5a472390bbd5ebcc7` | `9692D510…` (250,000 uqor, from acct-5) | `A4D4138C…` | `772B136A…` | `0xad11dab7…` (11015245, 403,207) | 6 → 7 |

Full hashes in `README.md` proof-table rows 11–13. All three
`upgraded=true`, `pubkeyHash` matches the signed record text, and
`verifyRecord` pre-flight was `true` before each submit.

### Negative case — the unrecordable proven account

A further test account (`qor1tz79pkdnjcuecny4daan47evldcdrd44v5jzmn` /
`0x00fa98944ebf227e06aae9c02d3308e5c1439a01`) was registered and rotated
(rotation tx `B832E3C5…`, `possessionProven=true`) but the registry's
`statusOf` for its EVM address is empty: it was derived coin-118,
whose bech32 is not the bech32 of its EVM address, and the registry is
keyed by EVM address. The committed CLI `rekey upgrade` path uses the
same coin-118-only derivation (`directSignerFromPrivateKey`) — it can
rotate, but the rotated account is not recordable until it derives
eth-natively. See `docs/REDTEAM.md` F-2.

**Update 30 Nov 2026 — CLI fix landed** (`cli/src/derivation.ts`,
`cli/test/derivation.test.ts`, 14 new tests, CLI 52/52): `rekey upgrade`
now auto-detects eth-native vs coin-118 from the old key file and
rotates eth-native accounts through `EthNativeSigner` (the lane that
recorded accounts 5–7), so a rotated eth-native account stays
recordable. The coin-118 lane is kept; the `qor1tz79pk…` account itself
remains unrecordable — rotation cannot change its classical key. No live
transaction was made for the fix; spend 0 QOR.

### F-1 — relayer window exhausted (30 Nov 2026)

The record relayer (`https://rekey-record-relayer.onrender.com`,
`/health` still 200) cannot broadcast: its deployer EVM window is
exhausted — verified via `fetchEvmWindow` 30 Nov ~09:10 EET (the last
window was Judge B's 1-tx Tillmark auto-window, opened 11010819,
expiry 11010919, fully consumed; `live=false`, remaining 0). Only the
deployer, in QoreX's own EVM-window screen, can open a new one. The
self-submitted records above are the mitigation, and are labelled as
such — same function, same signature check, same events.

### F-2 — relayer window reopened + eighth record via the relayer (30 Nov 2026)

The window was reopened the same morning by the coordinator, from
QoreX's own EVM-window screen in the VM Chrome (`:9226`, deployer
account active) — the only authorised path, since
`qorexSignAndBroadcast` refuses `MsgOpenEVMWindow` from dApp pages.
Two earlier browser agents had refused the step; the coordinator ran
it directly via CDP (`chrome-machine/scripts/rekey-relayer-window.mjs`,
adapted from the proven day-1 submit script `tl-g1-qx-window2.mjs`).
One fix on the way: the popup page goes stale after unlock, so the
script reloads it and re-reads before proceeding.

- Window tx
  [`6CCA9BFCED15648209E5DFAD0EF672A1A669808657D4C03799C4A13BCE6F67DE`](https://explore.qore.network/tx/6CCA9BFCED15648209E5DFAD0EF672A1A669808657D4C03799C4A13BCE6F67DE),
  height 11016378, code 0, gas 187,242/300,000, fee 45,000 uqor,
  hybrid-signed (`PQCHybridSignature`, algorithm 1) by QoreX itself.
  Params: 17,280 blocks / 50 txs / 1,200,000 uqor, expiry 11033658,
  scope "Any contract" — the cap field is in QOR units, so 1,200,000
  uqor was entered as `1.2`, and the screen has no scoped-target field
  (same finding as the Tillmark window check: QoreX v0.4.5 offers only
  `native` / `any`). The window is shared per-account, so a narrow
  window opened by any agent still breaks the relayer for everyone.
- Eighth record, same morning, fresh throwaway account 9 via
  `cli/scripts/gap-new-accounts.mjs --index 9 --fund-uqor 110000`
  (fund 110,000 uqor from the testkey test wallet, not the deployer):
  fund tx
  [`31DC9F7CFBB0D1A21F809B3E3F0282C495C135639580362A8FAFF224EB8B1AEA`](https://explore.qore.network/tx/31DC9F7CFBB0D1A21F809B3E3F0282C495C135639580362A8FAFF224EB8B1AEA),
  register tx
  [`6A1268C5BAE63972103AE90104A4D4DB0B76A9229E9191A489B3906DCB50D5AC`](https://explore.qore.network/tx/6A1268C5BAE63972103AE90104A4D4DB0B76A9229E9191A489B3906DCB50D5AC),
  rotate tx
  [`4B062FEFB83B3D37D283077F32C6BA41F137C9B21F3D4B0484E071AFB14F51AA`](https://explore.qore.network/tx/4B062FEFB83B3D37D283077F32C6BA41F137C9B21F3D4B0484E071AFB14F51AA),
  then `POST /record` → 200 + record tx
  [`0xe5ccb40db9fae0dd6263ff8ba1a43f929379c14a20fbd5d8bb97ab6f631359ee`](https://explore.qore.network/tx/0xe5ccb40db9fae0dd6263ff8ba1a43f929379c14a20fbd5d8bb97ab6f631359ee),
  block 11016596, status `0x1`, gas 500,000 (Diana floor), gas price
  112.5 gwei, from the relayer key `0xB9c49f02…` to registry v2.
  Account `qor16vmuyk06r59v3mhevlppak032sfrlsyjl948sg`
  (`0xd337c259fa1d0ac8eef967c21ed9f154123fc092`),
  `upgradeCount()` **7 → 8**, `upgradedAt` 1796024770 (record-block
  timestamp). Window after the record: live, 1/50 txs used,
  212,500/1,200,000 uqor used, 17,056 blocks left.
- Spend this round: deployer 101,250 uqor total (45,000 window fee +
  56,250 record gas at 112.5 gwei — matches the balance delta
  4,213.1065 → 4,213.00525 QOR); testkey 110,000 + 30,000 fee. Env
  seed never used or read.
- Footnote: the `windowTx FBFDE764…` / `windowLive` fields in
  `acct-8/report.json` are acct-8's own 100-block / 2-tx / 200,000-uqor
  window (sender `qor15nwenut8…`, height 11015216, code 0), opened by
  the gap agent so the throwaway could self-submit its record — not a
  deployer window.

### F-3 — unsigned record via the stale-signer escape hatch, live click-through (30 Nov 2026)

The UI escape hatch (commit `7ea91d4`) is proven live end to end from
the VM Chrome (`:9228`, profile `cft-profile-outside-sim2`, R2 wallet),
driven by the coordinator via CDP
(`chrome-machine/scripts/rekey-unsigned-live.mjs`). The R2 wallet is
the rotated account from the outside-user sim
(`qor1aczdc7vxfqpp0jl95xk6xqpufj0hvwjfzfcu0f` /
`0xee04dc7986480217cbe5a1ada3003c4c9f763a49`, rotation tx
`11259680A9FB969D0073F00B3F89FEA7E3C51296686C5937567673DFD2C14686`,
height 10986192): proven=true, upgraded=false before this record.

- Live site build `index-AcTOZKMZ.js` (main domain). The /app page now
  has tabs (Overview default); the check form is on the "Check a key"
  tab — the first driver run failed on the hidden input, the probe
  (`rekey-app-probe.mjs`) found the tabs, and the driver clicks
  `app-tab-check-key` first.
- Auto-connected (stored connection) as R2; record text
  `rekey:record|0xee04dc7986480217cbe5a1ada3003c4c9f763a49|0xdbce66ab655d64119c1b30a44cf8aed18855fc263cde05d4713bfc84fb663ea0`.
- Signed attempt: QoreX approve popup → Approve → the client gate
  refused the stale signature with the exact expected text ("QoreX
  signed this record with the key from before your rotation — the
  signature does not match your current proven key, so the chain would
  refuse it and nothing was submitted. Record before you rotate, or
  sign again once QoreX is using the current key."), the escape box
  appeared, and **zero relay POSTs** were made for the signed attempt
  (the gate blocks it before any POST).
- Unsigned click ("Record without a signature instead"):
  `POST /record-unsigned` → 200 +
  [`0x2cd87f2a432a5fd7f7132f013aa2a8f3dddce01291aebb527ad60e4fea869db4`](https://explore.qore.network/tx/0x2cd87f2a432a5fd7f7132f013aa2a8f3dddce01291aebb527ad60e4fea869db4),
  block 11019745, status success, gasUsed 250,000, from the relayer key
  `0xB9c49f02…` to registry v2, 1 log (`Upgraded`).
  `upgradeCount()` **8 → 9**, `upgraded(R2)` = true (verified
  independently via eth_call). The UI showed "Recorded on chain — tx
  0x2cd87f2a…869db4".
- The relayer's `POST /record-unsigned` endpoint is live (Render
  redeploy confirmed: an empty-body POST returns 400 "account must be
  a 0x address", not 404), and the live web bundle contains all five
  escape-hatch strings (`record-unsigned-button`,
  `record-unsigned-fallback`, `record-rotate-tip`, "Record without a
  signature instead", "record before you rotate").
- Window after the ninth record: 2/50 txs used through the reopened
  window (this is the second), 13,913 blocks left at the record block
  (expiry 11033658). Spend: relayer gas 250,000 × 112.5 gwei = 28,125
  uqor from the deployer via the window. Env seed never used or read.
- Driver note: the first version aborted after the success screen
  because its regex expected a full 64-hex hash in the visible text,
  but the UI truncates the hash in the link (`0x2cd87f2a…869db4`) — the
  full hash comes from the relay response. Fixed in the driver (read
  the link href); the record itself was already on chain.

### Gas-limit lesson (7th account)

The first record attempt for the 7th account was rejected at
`eth_sendRawTransaction` (viem −32000, "Missing or invalid
parameters"): a 1,000,000 gas limit × 150 gwei fee cap = 150,000 uqor
of headroom exceeded the account's 130,000-uqor balance. Retried at a
600,000 gas limit: mined, 403,207 gas used — the true execution cost,
below the 500,000 Diana receipt floor that masked it on earlier rows.
Fix committed in `cli/scripts/gap-self-record.mjs`.

### Test suites re-run by hand (RECORDED, 30 Nov 2026)

- Contracts: `forge test` — **46 passed, 0 failed** (RekeyRegistry 15,
  Signed 15, PopGate 10, AttackSurface 6).
- CLI: `npm test` (vitest) — **38 passed, 0 failed** (5 files).
- Server: `npm test` — **21 passed, 0 failed**.
- Web: `npm test` (vitest) — **123 passed, 0 failed** (9 files).
- End-to-end: `npm run test:e2e` (Playwright, desktop 1280 + mobile
  390) — **60 passed, 0 failed** (1.7m).
- `node scripts/verify-readme.mjs` — **122 checks, 0 failures**
  (head 11,015,580, `upgradeCount` live = 7).

### CLI derivation fix (RECORDED, 30 Nov 2026)

- CLI: `npm test` (vitest) — **52 passed, 0 failed** (6 files, +14 new
  derivation tests in `cli/test/derivation.test.ts`).
- `node scripts/verify-readme.mjs` — **122 checks, 0 failures**
  (re-run after the doc updates).
- Live read-only check: `node dist/cli.js status` on gap account 5
  (`qor1rwv7umrnwcx7fjygjfyejhe585mvcy5k2jls8v`, eth-native, proven)
  reads correctly at EVM block 11,016,066; `upgradeCount()` re-read
  live = 7. No live transaction was made for the fix; spend 0 QOR.
  The CLI's eth-native `--execute` has not yet been run live end to
  end — the lane is live-proven by the gap tooling (records 5–7) and
  the CLI construction is proven by an offline hybrid sign of a real
  rotate message plus stubbed dry-runs.

### Spend (this round, test funds only)

≈ 2.6 QOR from test wallets (testkey 1.5 QOR → ~0.149; acct-5 0.4 →
~0.031; accounts 6/7 retain ~0.219 each). Deployer untouched
(balance 4,213.2 QOR, 30 Nov 2026). Env seed never used or read.

### Live state, 1 Dec 2026 — upgradeCount 9 → 10 (RECORDED)

- `upgradeCount()` re-read live = **10** (eth_call, registry v2
  `0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd`, head 11,108,609, 1 Dec
  2026 ~23:08 EET). The brief for this fix said 9 — that was the live
  value at v19 time (1 Dec ~18:46 EET); the counter moved to 10 before
  this re-read, so 10 is what is written here, not 9.
- Tenth record: `record(tenth proven)` tx
  [`0xc717b975360b6c9050fa3c15477334051d4226092b02c830607157976d18b3ed`](https://explore.qore.network/tx/0xc717b975360b6c9050fa3c15477334051d4226092b02c830607157976d18b3ed),
  block 11106688, status `0x1`, gasUsed 250,000, from the relayer key
  `0xB9c49f02…` to registry v2, 1 log (`Upgraded`). Input selector
  `0x3465d6d5` = `record(address)` — the unsigned path via the
  relayer, same shape as the ninth record. Account
  `qor1x9h05upvd35v0pus68rx2dg3h4auc9772nry9j`
  (`0x316Efa702C6c68C78790D1c6653511Bd7bcC17de`),
  `upgraded()` = true, `pubkeyHash` =
  `0xfa710d3407da52297cb316abd1def403379b866d00468cce265150b7066df7e0`,
  `upgradedAt` 1796156410 (verified independently via eth_call; the
  `Upgraded` events between blocks 11019745 and 11108624 are exactly
  two — this tx and the ninth record's).
- The same account's rotation came first: the R5 live CLI rotation
  `DB876E0EF4CFC4BE7CB51E8198C3EF651B20325E326D1CE91ED66B9E6F461041`
  is a Cosmos tx, not an EVM one (no EVM receipt exists for it):
  `MsgRotatePQCKey`, height 11099435, code 0, sender
  `qor1x9h05upvd35v0pus68rx2dg3h4auc9772nry9j`. The rotation is what
  the tenth record records.
- The historical rows above that say `upgradeCount` = 1 (blocks
  10941431, 10941651) and the 30 Nov snapshots that say live = 7
  (head 11,015,580; block 11,016,066) are left as written: they were
  true at their blocks, and this note is the current value.
