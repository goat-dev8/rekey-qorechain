# Rekey — audit notes (two-stage QCAI)

Status: 29 Nov 2026. **QCAI Stage 1 DONE, Stage 2 DONE** — see below. No code changed between the stages.
Contract: `RekeyRegistry`, deployed on Diana at
`0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd`
(deploy tx `0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812`,
block 10955915; 3,947 bytes, byte-identical to source).
Source: `contracts/src/RekeyRegistry.sol` + `contracts/src/PqcStatus.sol`
(Solidity 0.8.24, no dependencies).
Audited file: the flattened `RekeyRegistry.flat.sol` (see
`~/workspace/qorechain-friend/qcai-flat/`).

## QCAI Stage 1 — DONE (29 Nov 2026)

- **Score: 85/100, MEDIUM** (0 Critical, 0 High, 1 Medium, 1 Low, 1 Info).
- **Report:** https://dashboard.qorechain.io/audits/QCAIA-1795976848027-09E00BBF
  (public; created 2026-11-29T18:27:28Z; setting "Ethereum (EVM/Solidity)").
- **Files:** `docs/audit/stage-1-2026-11-29.pdf` (generated locally from the
  dashboard's public API data — the dashboard's own "Export PDF" button is
  only shown in a signed-in session; the PDF content is the verbatim report
  text) + `docs/audit/stage-1-2026-11-29.json` (raw API response).
- **Cost:** 150 QOR (testnet). "Quantum Safe: Not scored" — expected on the
  EVM/Solidity setting.
- **Verdict after first-hand code review: 0 real findings.** All 3 are
  false positives / by design / not applicable. No code change, no redeploy.

| ID | Severity | Finding | Verdict + evidence |
|----|----------|---------|--------------------|
| ETH-001 | MEDIUM | "Unchecked External Calls" — `PqcStatus.read()` / `verify()` use staticcall without validating the return-data structure | **FALSE POSITIVE.** `read()` requires `ret.length >= MIN_RETURN_LEN` (160) before `abi.decode` (which itself validates the encoding structure), and every caller validates all four fields: `_requireProven` checks `registered`, `algorithmId == 1`, `possessionProven`, `key.length == 2592` (`RekeyRegistry.sol`). `verify()` requires `ret.length >= 32` and decodes a bool. A changed or malformed precompile ABI makes the call **revert (fail closed)**, never misinterpreted. No change. |
| ETH-002 | LOW | "Potential Replay Attack" — replaying a valid signature in `recordWithSignature()` | **BY DESIGN (documented in the contract).** The contract docstring states it: replaying the same valid signature only re-records the same account; `upgradeCount` counts **distinct** accounts, so a replay cannot inflate it. The signature is bound to `(account, keccak256(current pubkey))` and cannot be replayed for another account or key. The claimed impact ("gas waste / DoS by spamming") has no victim — the spammer pays their own gas. A nonce would add complexity for zero security gain. No change. |
| ETH-003 | INFO | "Missing ERC Standards" — no ERC-165 / ERC-721 | **NOT APPLICABLE.** A registry, not a token; no wallet or tool integration needs an ERC interface. No change. |

## QCAI Stage 2 — DONE (29 Nov 2026)

- **Score: 85/100, MEDIUM** (0 Critical, 0 High, 1 Medium, 1 Low, 1 Info).
  Same score as Stage 1 on the **same unchanged source** — the findings
  are the same themes, reworded (the "unchecked external calls" finding
  is now phrased as "unrestricted record()").
- **Report:** https://dashboard.qorechain.io/audits/QCAIA-1795980014741-B28EB2E9
  (public; generated 2026-11-29 21:20:28 EET; setting "Ethereum
  (EVM/Solidity)"; profile short ID #B2E9). The earlier recorded numeric
  ID `1795980028744` was wrong — the report's real ID is
  `QCAIA-1795980014741-B28EB2E9`.
- **Files:** `docs/audit/stage-2-2026-11-29.pdf` — **the authentic
  dashboard-exported PDF** (uploaded by the user), not a locally
  generated copy.
- **Cost:** 150 QOR (testnet). "Quantum Safe: Not scored" — expected on
  the EVM/Solidity setting.
- **Verdict after first-hand code review: 0 real findings.** Same
  verdicts as Stage 1; no code change, no redeploy.

| Severity | Finding | Verdict + evidence |
|----------|---------|--------------------|
| MEDIUM | "Unrestricted record() Function" — :77, anyone can call `record()` | **BY DESIGN (documented in the contract).** `record()` is unsigned on purpose: anyone may call it for any account, but the **precompile, not the caller, decides** — `_requireProven` reverts unless the account's current key is registered, ML-DSA-87, 2592 bytes, and possession-proven. An unrestricted caller cannot record an unproven account; the worst case is a wasted gas payment by the caller. The signed path (`recordWithSignature`) exists for self-proving records. No change. |
| LOW | "Potential Replay Attack Vector" — :92 | **BY DESIGN (documented in the contract).** Replaying the same valid signature only re-records the same account; `upgradeCount` counts **distinct** accounts, so a replay cannot inflate it. The signature is bound to `(account, keccak256(current pubkey))`. A nonce would add complexity for zero security gain. No change. |
| INFO | "Missing ERC Standards Implementation" | **NOT APPLICABLE.** A registry, not a token; no wallet or tool integration needs an ERC interface. No change. |

## Stage 2

All Stage 1 findings are worked through above (all false positive /
by-design / not applicable) and **no code changed**, so Stage 2 can run
now on the same source with the same "Ethereum (EVM/Solidity)" setting —
no redeploy needed. Run it, save the PDF to `docs/audit/`, and record the
score + findings here the same way.

## Docs follow-up (not a finding)

The `RekeyRegistry.sol` header comment still says "PROBE-GATED ... No live
QoreX signature has been verified through this contract yet (day-1 probe A,
NOT RUN)". That is stale: day-1 probe A **passed** on 29 Nov 2026 and the
live `record(proven)` transaction succeeded (`upgradeCount` = 1). Bundle
the comment fix into the next real contract change; do not edit the
audited source for a comment alone.
