# Rekey — Phase 0 probes (chain truth)

Status: P0.1–P0.5 DONE (29 Nov 2026). Testnet only: `qorechain-diana`, EVM chain id 9800.
Every hash, code and gas figure below was read from the live testnet or from a
command that ran here.

Labels: LIVE = read now from chain · RECORDED = a tx we made, with hash ·
ILLUSTRATION = anything else.

## Test account (LIVE)

- Bech32: `qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz`
- EVM: `0xB9c49f02fBcFaD4390A255F5647410e2E38d0D48`
- PQC account record (REST `GET /qorechain/pqc/v1/account/{addr}`):
  registered ML-DSA-87, `key_type: hybrid`, `possession_proven=false`,
  `classical_key_source: stored`, `migration_public_key: null`,
  `created_at_height: 10938962`.
- Bank balance: 71,586,921 uqor (71.59 QOR) + test ERC-20 balances.
- `pqcKeyStatus` via the registry's `statusOf`: `(true, 1, <2592 bytes>, false)` — legacy, as expected.

CORRECTION (29 Nov 2026): the account in the first version of this file
(`qor1lx7d8zz9dqe9gypag5ff6ku3695n78f6lrzqng`, EVM `0xF9BC…`) is the
coin-118 derivation of the same seed, NOT the funded account. The funded
eth-native (coin-60) derivation is `qor1h8zf7…` above. The coin-118
account holds 0 QOR; 1,500,000 uqor was sent to it by mistake during the
reclaim (tx `7C28511E…`, see EVIDENCE.md) and is parked there, recoverable.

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

## P0.1 — Legacy v1 account (DONE, RECORDED — prior work, 29 Nov 2026)

Throwaway `qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu`, funded with 2 QOR
(tx `F8A72E11B0903334050EB18D2BE4D3522F791B153EBB6AFE5BD5FC0F1603E78F`,
height 10940392, code 0, gas 201,021), key registered WITHOUT proof of
possession: tx
`B639A1097716D2368F67EC3357C1C6A9072DE3F8FF2120DAC80EE9A303F9AF70`
(height 10940395, code 0, gas 229,339). Confirmed
`pqcKeyStatus` → `possessionProven=false` via the CLI `status` command
and REST `possession_proven=false`.

## P0.2 — Rotation flips possessionProven (DONE, RECORDED — prior work, 29 Nov 2026)

CLI `upgrade --execute` on the throwaway: rotation tx
`322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D`
(height 10940416, code 0, gas 437,189). Status after:
`possession_proven=true`, address unchanged, new key fingerprint
`sha256…3fbb011c27e9d3a3`.

A SECOND rotation of the same throwaway (P0.4 probe, this session): tx
`B8E9E2D5CEE4FDB53BFFA5A00F2F8072985E5744B42FE8C4CDC39C5DFDB583F6`
(height 10941522, code 0, gas 441,421); still `possession_proven=true`,
new key fingerprint `sha256…9db6845363569d61`.

## P0.3 — Negative probe: rotation inside authz MsgExec (DONE, RECORDED — 29 Nov 2026)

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

Live attempt (RECORDED, 29 Nov 2026): a `MsgExec` wrapping a
`MsgRotatePQCKey` for the throwaway itself (fresh random new key, dummy
4627-byte signatures — the limiter checks type URLs, not signatures) was
broadcast from the throwaway, hybrid-signed. The chain REFUSED it at
broadcast (CheckTx, ante handler): **code 4, codespace `sdk`,
`found disabled msg type: /qorechain.pqc.v1.MsgRotatePQCKey: unauthorized`**.
There is deliberately NO tx hash: the tx never landed. No grant existed
and none was needed — the refusal happens before execution. Script:
`cli/scripts/stage4-p03-p04.mjs`.

## P0.4 — Rotation closes EVM window / deletes 7702 consent (DONE, RECORDED — 29 Nov 2026)

Throwaway `qor1flgnfr…` before rotation #2: no window
(`found:false, live:false`), no 7702 consent (`found:false`, nonce 3).
Window opened: tx
`9B7F0E63201708F2F6354A2E4F8BE7DA10D1D9D0B464C17E547EE08EABD29D14`
(height 10941517, code 0, gas 167,153, `MsgOpenEVMWindow`, 100 blocks /
5 txs / 100,000 uqor); window read back live (`found:true, live:true`).
Rotation #2: tx
`B8E9E2D5CEE4FDB53BFFA5A00F2F8072985E5744B42FE8C4CDC39C5DFDB583F6`
(height 10941522, code 0, gas 441,421). Window after rotation:
**`found:false, live:false` — CLOSED.** 7702 consent after: still
`found:false` (none existed before, none after — the consent-deletion half
could not be exercised because no consent was ever granted for this
account; recorded honestly, not claimed). Script:
`cli/scripts/stage4-p03-p04.mjs`.

## P0.5 — Legacy key derivability (DONE, LIVE — 29 Nov 2026)

For the legacy account `qor1h8zf7…` (REST, 29 Nov 2026):
`classical_key_source: stored`, `migration_public_key: null`,
`migration_algorithm_id: 0`, `key_type: hybrid`, `algorithm_id: 1`.
Decisive check: the on-chain public key's SHA-256 fingerprint is
`a496cc997b0c7008` — EXACTLY the fingerprint of the PQC keypair derived
from the seed by the SDK's canonical derivation
(`deriveUnifiedAccount`: `shake256("qorechain:pqc:v1|" + cosmos + "|" +
mnemonic)`). So this legacy key IS recoverable from the mnemonic by its
holder, and the account IS upgradeable by the seed holder (rotation needs
the old secret; it is not lost). `migration_public_key: null` means no
migration path was recorded for it. Accounts whose old key is genuinely
lost remain un-upgradeable by anyone — the UI must keep saying so.

## BLOCKER — testnet funding (RESOLVED 29 Nov 2026)

The original blocker (the coin-118 derivation holding 0 QOR) was a wrong
address: the seed's eth-native (coin-60) account `qor1h8zf7…` holds the
faucet funds (71.59 QOR) and its PQC key was already registered legacy.
Deployment and all live probes ran from that account. See
`docs/EVIDENCE.md` for the full funding note (including 1.5 QOR parked
at the coin-118 derivation by an early reclaim to the wrong address).

What is NOT blocked: contract unit tests (done — 25/25 pass, see
`contracts/`), docs reads, read-only chain queries.

## Tool versions used

- Foundry forge/cast 1.10.1 (commit 7c15a1dd), solc 0.8.24, forge-std v1.17.0.
- qorechaind v3.2.8 release binary (verified) and v3.2.10 manifest binary (verified).
- `forge test` (29 Nov 2026, from scratch after `forge clean`): **25 passed, 0 failed, 0 skipped** (15 RekeyRegistry + 10 PopGate).
- CLI `npm test` (vitest, 29 Nov 2026): **31 passed, 0 failed** (4 files).
- Proxy `npm test` (node:test, 29 Nov 2026): **10 passed, 0 failed** (4 suites).
