# Rekey contracts — RekeyRegistry + PopGate

Testnet only: `qorechain-diana`, EVM chain id 9800. Solidity 0.8.24, Foundry.

## What they do

- **RekeyRegistry** — records post-quantum key upgrades by reading chain
  state, never by self-report. `record(address)` reads `pqcKeyStatus` from
  the PQC Key Status precompile (`0x0000000000000000000000000000000000000a02`)
  and counts the account only when the CURRENT key is a registered ML-DSA-87
  key with a verified proof of possession:
  `registered && algorithmId == 1 && possessionProven && pubkey.length == 2592`.
  It stores `upgraded[addr]`, `pubkeyHash[addr]` (keccak256 of the proven
  public key), `upgradedAt[addr]`, a distinct-account `upgradeCount`, and
  emits `Upgraded(account, pubkeyHash, upgradedAt)`. Re-recording the same
  account updates its hash/timestamp but does not increment the counter.
- **Signed record (Pattern A, verified live 29 Nov 2026)** —
  `recordWithSignature(account, newKeyHash, signature)` additionally
  requires the CURRENT key itself to have signed the record text
  `rekey:record|<0x address>|<0x keccak256(pubkey)>`, verified on chain
  with `pqcVerify` (precompile `0x...0a01`) over the QoreX-prefixed bytes
  `qorechain-msg-v1|qorechain-diana|` + record text. `verifyRecord(...)`
  is the pre-flight view; `recordData(...)` / `prefixedRecordData(...)`
  expose the exact bytes. The deployed registry does NOT have this
  function yet — redeploy required, see `../docs/PART_B.md`. The signed
  path is verified live (day-1 probe A, 29 Nov 2026: 4,627-byte ML-DSA-87
  signature, on-chain pqcVerify, tx B181F4AC8…) and signs through the
  native lane only.
- **PopGate** — demo gate. `requireProven(address)` reverts unless the same
  four conditions hold, with the revert reason
  `The key was registered without a proof of possession` for a legacy key.
  `isProven(address)` is the non-reverting view of the same check.
- **PqcStatus** (shared library) — low-level `staticcall` to the precompile
  with a return-length check (`>= 160` bytes) before `abi.decode`, so an
  inactive precompile (success + empty data) reverts with
  `precompile not active` instead of decoding garbage. A three-value decode
  would silently drop possession — this reads all four values.

## Deployment (testnet)

Deployer: `0xB9c49f02fBcFaD4390A255F5647410e2E38d0D48`
(`qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz`). EVM window opened first
(tx `5AE90BFA155C974059B2CD5CDE15F37EA8B6E424043421C3AB3ED45AE8AAA580`).
Full live evidence: [`../docs/EVIDENCE.md`](../docs/EVIDENCE.md).

| Contract | Address | Deploy tx |
|---|---|---|
| RekeyRegistry (v2, redeploy 29 Nov 2026 — v1 `0x0501e1b9…` had no `recordWithSignature`) | [`0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd`](https://explore.qore.network/address/0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd) | [`0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812`](https://explore.qore.network/tx/0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812) (block 10955915, gas 906,669) |
| PopGate | [`0x19632c1e3da259e19f049ed6a5090f40d7f4e797`](https://explore.qore.network/address/0x19632c1e3da259e19f049ed6a5090f40d7f4e797) | [`0xdd87acead39907078e6a0cc1f28a6619dfdb627668bb549d419b31ed10daae5d`](https://explore.qore.network/tx/0xdd87acead39907078e6a0cc1f28a6619dfdb627668bb549d419b31ed10daae5d) (block 10941351, gas 364,390) |

Verify: `cast code <address> --rpc-url https://evm-testnet.qore.host`
must be non-empty (LIVE: RekeyRegistry v2 7,894 hex chars = 3,947 bytes,
byte-identical to the fresh forge build; PopGate 2,878).
Explorer: `https://explore.qore.network`.

Live test plan (after deploy): call `record()` for the legacy test account
before rotation — must revert; rotate the account's key; call `record()`
again — counter +1. See `../docs/PROBES.md` and `../docs/EVIDENCE.md`.
Done 29 Nov 2026: `record(legacy)` reverted (tx `0xf6e2ddb1…`, counter
stayed 0); `record(proven)` succeeded (tx `0x8e1217a3…`, counter 0 → 1);
`PopGate.requireProven(legacy)` reverted with the exact reason (tx
`0x9fcbb451…`); `requireProven(proven)` passed (tx `0x45cb0b5c…`).
Redeploy v2 the same day (new registry `0xbe6ee0e5…`, block 10955915):
`record(legacy)` reverted again on chain (tx `0xd05b70cb…`, block 10955917,
counter stayed 0) and `record(proven)` succeeded again (tx `0x2f629da4…`,
block 10955920, counter 0 → 1); `verifyRecord` = false and
`recordWithSignature` reverts on a bad signature.

## Tests

```sh
cd contracts
forge test
```

29 Nov 2026: **25 passed, 0 failed, 0 skipped**
(15 RekeyRegistry + 10 PopGate). The precompile is mocked with `vm.etch` at
`0x...0a02` using a deterministic mock (`test/MockPqcKeyStatus.sol`): status
matrix unregistered / legacy / proven / wrong algorithm / short pubkey /
2591- and 2593-byte pubkeys / empty return / truncated return; attack tests
double-record, record-after-key-goes-legacy, PopGate revert on legacy. Note:
`vm.etch` copies code only, not storage, so the mock derives its answers
from the queried address plus one `epoch` word set via `vm.store` — see the
mock's header comment.

Signed-record tests (`test/RekeyRegistrySigned.t.sol`, 15 tests, added
29 Nov 2026, run pending): `recordWithSignature` happy path + both
events, `verifyRecord` view, replay counting once, reverts on wrong
signature / wrong account / wrong key hash / stale hash after rotation /
legacy key / short signature. `pqcVerify` is mocked the same way
(`test/MockPqcVerify.sol`, etched at `0x...0a01`, true only for the exact
triple the test sets) — the mock pins the contract logic, not ML-DSA
maths; the maths is proven on chain by the ProbeVerifier fixture, whose
shape one test pins by reading
`../../probes/signarbitrary-prefix-fixture.json` (see `foundry.toml`
`fs_permissions`).

## Threat model

- **The chain is the authority.** The registry never trusts a caller-supplied
  claim; it reads `pqcKeyStatus` itself on every `record()`. There is no
  owner, no allowlist, no admin key. Anyone may call `record()` for any
  address; the precompile decides.
- **The web app never sees a secret.** Rotation is dual-signed by the old
  and new ML-DSA-87 keys and hybrid-signed by the old key; it runs in the
  wallet's own key screen or a local companion that holds the old key on the
  user's device. No secret ever touches a web page, this repo, or these
  contracts.
- **No delegate can rotate for the owner.** The chain refuses
  `MsgRotatePQCKey` inside authz `MsgExec` at any depth
  (`pqc-rotation-replay-guard`, enabled on Diana). A grant cannot be used to
  replay a rotation.
- **The counter cannot be inflated by self-report.** Only a key the chain
  reports as proven counts, and each account counts once.
- **What the contracts do NOT check:** key content. A 2592-byte key of all
  zeros passes the length check in the unit tests — on chain that case cannot
  occur because registration/rotation refuse degenerate keys (pqc code 230:
  the new key's `t1` part all zero). The chain is the content filter; the
  contracts enforce the shape the chain guarantees.

## Honesty table

| Claim | Label | Evidence |
|---|---|---|
| `pqcKeyStatus` returns `(registered, algorithmId, pubkey, possessionProven)` | LIVE | Docs + `cast call` on Diana (see `../docs/PROBES.md`) |
| Precompile `0x...0a02` active on Diana | LIVE | `GET /cosmos/evm/vm/v1/params` |
| Rotation flips `possessionProven` false → true, same address | RECORDED (prior work) | Tx `4A61E4E5728B2261E90906259DB7DA3EFDA5FC3DFB4CBD4BC3D397239758BE58`, code 0, gas 457,850, fee 0.07 QOR — re-probe pending in this repo (P0.2) |
| Unit tests 25/25 pass | RECORDED | `forge test`, 29 Nov 2026 |
| Contract addresses, deploy txs, live `record()` before/after rotation | RECORDED | Deployed 29 Nov 2026 — see Deployment above and `../docs/EVIDENCE.md` |
| Unit tests 25/25 pass | RECORDED | `forge clean && forge test`, 29 Nov 2026 (run by hand) |
| Live `record(proven)` counter 0 → 1 (v2 registry) | RECORDED | Tx `0x2f629da4060985d9a0e81c919b2b24905ca1c7e9b2b3871816b5f8aaa947533c`, block 10955920 (v1: `0x8e1217a3…`, block 10941431) |
| Live `PopGate` revert on legacy | RECORDED | Tx `0x9fcbb451b727e5ad7060dd3bc3be48252511361aed41c64c5e0f2431ee7e6873`, block 10941447, reason `The key was registered without a proof of possession` |

## Known limits

- Rotation closes any open EVM window and deletes any EIP-7702 consent.
  The upgrade screen must say so before the user rotates.
- An account whose old key is lost cannot be upgraded by anyone — only the
  holder of the old ML-DSA-87 secret can rotate.
- A previously used key cannot be rotated back to (pqc code 232); every
  rotation needs a fresh random key.
- Rotation through authz is refused by the chain; no agent or delegate can
  rotate for the owner.
- Testnet only. The precompiles are not active on mainnet; no mainnet claim
  is made anywhere in this repo.
- Receipt `gasUsed` is floored at 50% of the gas limit on Diana; keep
  explicit gas tight. Rotation needs ~458k gas.

## Funding (resolved)

The original blocker (deployer account with 0 QOR) is resolved: the
seed-derived eth-native account (`qor1h8zf7…`, EVM `0xB9c4…`) holds the
faucet funds (71.59 QOR) and its PQC key was already registered. The
coin-118 derivation (`qor1lx7d…`) is a different, empty account — see
`../docs/PROBES.md` P0.5 and `../docs/EVIDENCE.md` for the full story,
including 1.5 QOR parked at the coin-118 derivation by an early reclaim
to the wrong address (recoverable, not lost).
