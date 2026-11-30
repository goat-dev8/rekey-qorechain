# Rekey — red-team report

**Date:** 30 Nov 2026. **Scope:** `RekeyRegistry` v2
(`0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd`), `PopGate`
(`0x19632c1e3da259e19f049ed6a5090f40d7f4e797`), the signed-record path,
the record relayer, and the CLI derivation. Diana testnet only.

**Method — what was actually executed, not assumed:**

- `forge test` in `contracts/` — **46 passed, 0 failed**, re-run 30 Nov
  2026 by hand on this machine (`~/.foundry/bin/forge`; the suite runs
  against **mock** precompiles — `MockPqcKeyStatus`,
  `MockPqcVerify` — so every forge verdict below is a *contract-logic*
  verdict, not a live-precompile verdict).
- **Live on-chain probes** — the proof tables in `README.md` (rows 1–13)
  run against the real Diana precompiles (`0x…0a01`, `0x…0a02`): legacy
  reverts, replay counts once, PopGate refusals, and seven distinct
  accounts recorded.
- **QCAI Stage 1 + Stage 2** — both 85/100 MEDIUM, 0 Critical, 0 High,
  0 real findings (see `README.md` + `docs/AUDIT.md`).
- CLI 38/38, server 21/21, web vitest 123/123, web e2e 60/60 — re-run
  30 Nov 2026 (see `README.md` test table).

**Verdict: 0 exploitable findings.** Three operational findings
(F-1, F-2, F-3 below) are real, documented, and partially open.

## Attack table

| # | Attack | Vector | Evidence | Verdict |
|---|---|---|---|---|
| A-1 | Record a legacy (unproven) key | `record(legacy)` | Forge `test_recordLegacy_revertsPopReason`; **live** row 1: tx `0xd05b70cb…` reverted, counter stayed 0 | BLOCKED |
| A-2 | Record an unregistered account | `record()` with no key | Forge `test_recordUnregistered_reverts` | BLOCKED |
| A-3 | Record with a non-ML-DSA-87 algorithm | `record()` with `algorithmId != 1` | Forge `test_recordWrongAlgorithm_reverts` | BLOCKED |
| A-4 | Record with a short / degenerate-length key | 2591- and 2593-byte keys | Forge `test_recordShortPubkey_reverts`, `test_recordDegenerateLength2591_reverts`, `test_recordDegenerateLength2593_reverts` | BLOCKED |
| A-5 | Zero-address record / gate check | `record(0x0)`, `isProven(0x0)` | Forge `test_recordZeroAddressReverts`, `test_popGateZeroAddressReverts` | BLOCKED |
| A-6 | Replay a valid signature to inflate the counter | Same `recordWithSignature` twice | Forge `test_replayOfSameSignature_countsOnce`; **live** row 7 + the row 8/9 re-records: counter stayed, stored hash updated | NO EFFECT — by design; counter counts distinct accounts |
| A-7 | Signature for another account | `recordWithSignature(victim, hash, mySig)` | Forge `test_signatureForAnotherAccount_reverts` | BLOCKED |
| A-8 | Wrong key hash | `recordWithSignature(acct, wrongHash, sig)` | Forge `test_wrongKeyHash_reverts` | BLOCKED |
| A-9 | Stale signature after a second rotation | Old key's signature after re-rotation | Forge `test_staleHashAfterRotation_reverts` | BLOCKED |
| A-10 | Wrong or truncated signature | Garbage / short `signature` bytes | Forge `test_wrongSignature_reverts`, `test_shortSignature_reverts`, `test_verifyRecordView_falseOnWrongSignature` | BLOCKED |
| A-11 | Signed record for a legacy key | `recordWithSignature(legacy, …)` | Forge `test_legacyKey_signedRecord_reverts`, `test_verifyRecordView_falseOnLegacy` | BLOCKED |
| A-12 | Relayer forges a signed record | Relayer submits a record the owner never signed | Code + live: the relayer holds no PQ key; `recordWithSignature` rebuilds the record text and verifies the 4,627-byte ML-DSA-87 signature **on chain** (`pqcVerify`). A forged submission reverts. The relayer can censor (refuse to submit) but never forge | BLOCKED by construction |
| A-13 | PopGate bypass by a legacy account | `requireProven(legacy)` | Forge PopGate suite (10 tests: legacy / unregistered / wrong-algorithm / short-key / inactive-precompile / truncated-return all revert); **live** rows 5–6: legacy reverts with "The key was registered without a proof of possession", proven passes | BLOCKED |
| A-14 | Fake / inactive / truncated precompile answer | Precompile returns empty or short data | Forge `test_recordInactivePrecompile_reverts`, `test_recordTruncatedReturn_reverts`, `test_isProven_inactivePrecompileReverts`, `test_isProven_truncatedReturnReverts`; `PqcStatus.read()` requires ≥ 160 bytes before decoding | BLOCKED — fail closed |
| A-15 | Unsigned `record()` spam / griefing | Anyone calls `record()` for any proven account | Forge `test_recordIsPermissionlessByDesign`, `test_doubleRecordByDifferentCallersCountsOnce`; **live**: re-records update hash/timestamp only. The caller pays the gas, never a victim; the counter cannot be inflated | NO VULNERABILITY — permissionless by design |
| A-16 | A website rotates your key for you | Malicious page triggers rotation | Rotation is dual-signed (old + new key) and hybrid-signed by the old key; the chain refuses rotation through authz; QoreX refuses key management from websites. The page never holds a key and has no key input | IMPOSSIBLE by construction |

## Findings (real, not theoretical)

### F-1 — Relayer cannot submit right now (availability, not forgery) — OPEN, needs a browser step

The relayer's `/health` still answers 200, but it cannot broadcast:
its deployer EVM window is exhausted (verified 30 Nov 2026 ~09:10 EET
via `fetchEvmWindow` — the last window was fully consumed). Only the
deployer, in QoreX's own EVM-window screen, can open a new one. This is
a live product defect: the site's "Record it" (relayer) path is
currently broken. **Mitigation proven live:** the self-submit path —
the account opens its own registry-scoped window and submits the same
signed record — recorded accounts 5–7 (README rows 11–13). A relayer
that can only censor is a weaker failure mode than one that could
forge, but the outage is real and is labelled as such in the README.

### F-2 — Coin-118-derived accounts are invisible to the registry — FIXED (CLI, 30 Nov 2026)

A proven account derived coin-118 (`qor1tz79pk…`, rotation tx
`B832E3C5…`, `possessionProven=true`) has an **empty** `statusOf`:
coin-118 bech32 is not the bech32 of the account's EVM address, and
the registry is keyed by EVM address. The account is genuinely proven
and genuinely unrecordable. Recordable accounts must be eth-native
(`qor` == bech32 of the EVM address). The committed CLI `rekey
upgrade` path used the same coin-118-only derivation
(`directSignerFromPrivateKey`) — it can rotate, but the rotated
account cannot be recorded until it derives eth-natively. Not an
exploit (no one gains from it), but a footgun that silently drops a
legitimate user. Fix: derive eth-natively in the CLI upgrade path.

**Fix landed 30 Nov 2026** (`cli/src/derivation.ts`, `cli/src/upgrade.ts`,
tests `cli/test/derivation.test.ts`, 14 new tests, CLI 52/52): `rekey
upgrade` auto-detects the derivation from the old key file's classical
key and rotates eth-native accounts through `EthNativeSigner` — the same
lane that recorded accounts 5–7 — so a rotated eth-native account stays
recordable. The coin-118 lane is kept for old accounts, with the limit
stated in the CLI output and docs: rotation cannot change the classical
key, so a coin-118 account stays unrecordable. The `qor1tz79pk…` account
itself remains unrecordable. Honest scope: the CLI's eth-native
`--execute` has not yet been run live end to end (needs a fresh legacy
eth-native account); the lane is live-proven by the gap tooling and the
CLI construction is proven by an offline hybrid sign of a real rotate
message plus stubbed dry-runs. No live transaction was made for the fix;
spend 0 QOR.

### F-3 — Gas estimation undercounts; window charges limit × fee cap — FIXED, documented

Two live lessons, both now handled in the tooling:

- The first `record(proven)` tx reverted out of gas: the estimator
  returned 53,000 against a true cost of 126,060. Fix: estimate with
  raw `eth_estimateGas` and pad 1.5× (README, failed-attempt note).
- The seventh account's first record attempt was rejected by the node:
  a 1,000,000 gas limit × 150 gwei fee cap = 150,000 uqor of headroom
  exceeded the account's 130,000-uqor balance. Fix: 600,000 gas limit
  (`cli/scripts/gap-self-record.mjs`); the receipt's 403,207 gas is
  the true execution cost, below the 500,000 Diana receipt floor that
  masked it on earlier rows.

### F-4 — Zero-filled 2,592-byte key passes the length check (mock only) — NOT A LIVE ISSUE

Forge `test_zeroFilled2592ByteKey_passesLengthCheck` passes by design:
the length check is one of four conditions (`registered &&
algorithmId == 1 && possessionProven && pubkey.length == 2592`). A
zero-filled key cannot satisfy the other three on a live chain — no
such account exists in the precompile's state. The live precompile,
not the length check, is the authority. Recorded here so the passing
test is not misread as a hole.

### Known and deliberate (not findings)

- **The deployer key is the demo's legacy key.** Deliberate: the
  legacy account is the demo's refusal case. Rotating it would destroy
  the demo. Testnet funds only. No rotation is planned (user-delegated
  decision, 30 Nov 2026).
- **QCAI ETH-001 (MEDIUM)** — "unchecked external calls": false
  positive, see `docs/AUDIT.md`. `read()` requires `ret.length >= 160`
  before `abi.decode`; a malformed precompile answer reverts (fail
  closed), never misinterpreted.
- **QCAI ETH-002 (LOW)** — "replay attack vector": by design (A-6).
- **QCAI ETH-003 (INFO)** — "missing ERC standards": not applicable;
  the registry is not a token.

## What was NOT tested

- **Clean install of the CLI from npm** — `@qorechain/rekey-cli` is
  not published (registry 404, re-checked 30 Nov 2026). No npm
  credentials are available to this agent; publishing needs a
  user-provided npm login.
- **A real outside user rotating** — none has yet. All seven recorded
  accounts are team test accounts.
- **QoreX's own "Rotate post-quantum key" screen, clicked through** —
  the button was seen in QoreX's home menu (captured 29 Nov 2026); what
  it opens has not been probed.
- **Mainnet** — not applicable; Diana testnet only.
- **The legacy census** — "17 of 190" is one walk of recent signers
  (28 Nov 2026), a sample, not a census. A larger read-only signer walk
  would strengthen the claim; it was not run in this round.
