# Rekey — Phase 0 probes (chain truth)

Status: IN PROGRESS (29 Nov 2026). Testnet only: `qorechain-diana`, EVM chain id 9800.
Every hash, code and gas figure below was read from the live testnet or from a
command that ran here. Items marked PENDING have not run yet.

Labels: LIVE = read now from chain · RECORDED = a tx we made, with hash ·
ILLUSTRATION = anything else.

## Test account (LIVE)

- Bech32: `qor1lx7d8zz9dqe9gypag5ff6ku3695n78f6lrzqng`
- EVM: `0xF9BCD38845683254103D45129D5B91D1693F1D3A`
- PQC account record (REST `GET /qorechain/pqc/v1/account/{addr}`): `{"found":false,"account":null}` — no key registered yet.
- Bank balance: empty. EVM balance: `0`.
- `pqcKeyStatus` via cast (LIVE): `(false, 0, 0x, false)` — unregistered, as expected.

## P0.0 — Docs + live precompile status (LIVE, 29 Nov 2026)

Read in full:
- `https://docs.qorechain.io/developer-guide/post-quantum-signing` — Key rotation
  (same algorithm): rotation is dual-signed, old + new key both sign
  `qorechain-pqc-rotate-v1|chainId|algorithm|account|oldPubHex|newPubHex`; the
  tx itself is hybrid-signed by the OLD key. CLI:
  `qorechaind tx pqc rotate-key --old-derivation <d> --new-random --new-key-out <file>`
  with `--gas 600000 --fees 60000uqor`. Refusals: degenerate key code 230,
  previously-used key code 232, authz refusal (see P0.3). PoP message:
  `qorechain-pqc-pop-v1|<chain-id>|1|<address>|<pubkey hex>`.
- `https://docs.qorechain.io/developer-guide/evm-precompiles` — `pqcKeyStatus`
  at `0x0000000000000000000000000000000000000a02` returns the 4-tuple
  `(bool registered, uint8 algorithmId, bytes pubkey, bool possessionProven)`
  since v3.2.4; inactive precompile answers success with EMPTY data, so the
  return length must be checked before `abi.decode`. Revert reason in the
  docs' own checker example: "The key was registered without a proof of
  possession".

Live precompile list (LIVE, `GET /cosmos/evm/vm/v1/params`):
`0x0000000000000000000000000000000000000901`,
`0x0000000000000000000000000000000000000c01`,
`0x0000000000000000000000000000000000000a01`,
`0x0000000000000000000000000000000000000a02` — PQC Key Status IS active on Diana.

Chain version (LIVE, testnet manifest `https://download.qore.host/testnet/latest.json`):
testnet runs **v3.2.10** (final-r2, gov proposal 43, height 10,654,800),
`minCompatible: 3.2.10`. CLI binaries obtained: v3.2.8 release binary (SHA-256
verified against `SHA256SUMS-ci-build`) and v3.2.10 from the manifest URL
(SHA-256 verified against the manifest). The v3.2.10 binary is the one to use
for signing on this chain.

## P0.1 — Legacy v1 account (PENDING — blocked on funding)

Plan: `qorechaind tx pqc gen-key rekey-legacy`, then legacy
`qorechaind tx pqc register-key <pubkey-hex> hybrid` (no `--pqc-key`, so no
proof of possession). Confirm `pqcKeyStatus` returns
`possessionProven=false` via cast and REST `possession_proven=false`.

## P0.2 — Rotation flips possessionProven (PENDING — blocked on funding)

Plan: `qorechaind tx pqc rotate-key --old-derivation adapter --new-random
--new-key-out rekey-new --from testkey --chain-id qorechain-diana
--gas 600000 --fees 60000uqor -y` (mnemonic via stdin file, never logged).
Confirm code 0, `possessionProven=true`, address unchanged; record tx hash,
gas used and fee.

## P0.3 — Negative probe: rotation inside authz MsgExec (PENDING live tx — blocked on funding)

Source-verified from the chain code (LIVE, read 29 Nov 2026 from
`qorechain-core` HEAD):
- `x/pqc/types/key_integrity.go`, `PQCKeyManagementMsgTypeURLs()`, includes
  `MsgRotatePQCKey` (also `MsgRegisterPQCKey`, `MsgRegisterPQCKeyV2`,
  `MsgMigratePQCKey`, both KEM key messages, `MsgRegisterPQCMultisig`).
- `app/ante_pqc_authz.go`, `pqcKeyAuthzLimiter`: refuses an account's own
  post-quantum key messages (register, rotate, migrate) inside authz
  `MsgExec`, nested to any depth, via `NewAuthzLimiterDecorator(...)`,
  gated on feature `pqc-rotation-replay-guard`. Reason in code: a grant let a
  grantee replay a rotation the account had signed before a key cycle
  (QSR-2026-0521, 0506).
- Live feature flag (LIVE, `GET /qorechain/pqc/v1/protocol_features`):
  `pqc-rotation-replay-guard: enabled=true`. Also enabled:
  `pqc-consent-authz-limiter: enabled=true` (EVM window / 7702 consent
  messages are likewise not delegable).

Still to do live: build a `MsgExec` wrapping `MsgRotatePQCKey` and broadcast;
expect refusal. Record the exact error code / message.

## P0.4 — Rotation closes EVM window / deletes 7702 consent (PENDING — blocked on funding)

Plan: open an EVM window and (if applicable) an EIP-7702 consent before the
P0.2 rotation; after rotation, read
`GET /qorechain/pqc/v1/evm_window/{addr}` and
`GET /qorechain/pqc/v1/evm_delegation_consent/{addr}` and confirm both are
closed/deleted. Record the before/after responses.

## P0.5 — Legacy key derivability (PENDING — blocked on funding)

Plan: after P0.1, read REST `classical_key_source` / `migration_public_key`
fields for the legacy account and record whether the old key is recoverable
from the mnemonic (canonical vs legacy derivation).

## BLOCKER — testnet funding

The test account holds 0 QOR. The faucet (`https://dashboard.qorechain.io/faucet`)
pays 100 QOR per 24h per account/address but **requires dashboard sign-in in a
browser**; there is no public faucet API. No probe that broadcasts a tx
(P0.1, P0.2, P0.3, P0.4, P0.5, contract deployment) can run until 100 QOR is
claimed to `qor1lx7d8zz9dqe9gypag5ff6ku3695n78f6lrzqng`.

What is NOT blocked: contract unit tests (done — 25/25 pass, see
`contracts/`), docs reads, read-only chain queries.

## Tool versions used

- Foundry forge/cast 1.10.1 (commit 7c15a1dd), solc 0.8.24, forge-std v1.17.0.
- qorechaind v3.2.8 release binary (verified) and v3.2.10 manifest binary (verified).
- `forge test` (29 Nov 2026): **25 passed, 0 failed, 0 skipped** (15 RekeyRegistry + 10 PopGate).
