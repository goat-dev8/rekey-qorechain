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

| Contract | Address | Deploy tx |
|---|---|---|
| RekeyRegistry | TBD — deploy pending funding (see below) | TBD |
| PopGate | TBD — deploy pending funding (see below) | TBD |

Verify: `cast code <address> --rpc-url https://evm-testnet.qore.host`
must be non-empty. Explorer: `https://explore.qore.network`.

Live test plan (after deploy): call `record()` for the legacy test account
before rotation — must revert; rotate the account's key; call `record()`
again — counter +1. See `../docs/PROBES.md` and `../docs/EVIDENCE.md`.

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
| Contract addresses, deploy txs, live `record()` before/after rotation | TBD | Blocked on testnet funding — see below |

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

## Blocker — testnet funding

The deployer/test account
(`qor1lx7d8zz9dqe9gypag5ff6ku3695n78f6lrzqng`) holds 0 QOR. The faucet
(`https://dashboard.qorechain.io/faucet`) pays 100 QOR per 24h but requires
dashboard sign-in in a browser; there is no public faucet API. Deployment
and all live probes wait on that claim.
