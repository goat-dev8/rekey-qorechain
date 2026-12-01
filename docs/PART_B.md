# Rekey — Part B1 delivery note (29 Nov 2026)

Approved decision: `~/workspace/user/files/WALLET_DECISION_FRIEND_ENTRIES.md`
(§B1). Verification status: `~/workspace/qorechain-friend/probes/README.md`.
Built on top of commits `da0b281` + `7725e00` (QoreX connect EVM + native +
auto-reconnect + live `pqcKeyStatus`) — not rewritten.

## What changed

### 1. Visitor: paste-only, no wallet anywhere on entry
- `/app` no longer mounts `WalletConnect` at the top. The start-here box
  says "no wallet needed": paste an address → live `pqcKeyStatus` read.
- The QoreX connect button now lives ONLY inside `RecordPanel`
  (`web/src/components/RecordPanel.tsx`), shown only after a LIVE proven
  status, for the owner. `WalletConnect` gained a `recordMode` prop: in
  it the EVM lane is hidden (recording signs with the native lane only),
  a remembered EVM connection is not auto-reconnected, and the native
  provider + qor1 address are exposed to the parent
  (`onNativeProvider`, `onBech32Connected`).
- `StatusCheck` no longer auto-checks a connected wallet address.

### 2. Rotation: local CLI (NOT PUBLISHED on npm — local install only)
- Package name: **`@qorechain/rekey-cli`** (`cli/package.json`,
  `private` removed, `files: [dist, README]`, `publishConfig.access:
  public`, `prepublishOnly: build`).
  - Plain `rekey` is TAKEN on npm: `rekey@0.9.0` (2014, Matthew
    Forrester / forbesmyester, an unrelated array→object helper) —
    verified against the npm registry 29 Nov 2026.
  - `@qorechain/rekey-cli` returned **404** from the registry the same
    day (not published). `@rekey/cli` also 404s — but the `@qorechain`
    scope matches the QoreChain org and is the documented name.
  - **Pending: publish access to the `@qorechain` npm org.** Until it is
    published, the install name returns 404 from the registry and the local
    install (`cd cli && npm install && npm run build`) is the way in.
- Exact command (read-only status, the form on the site):
  `node dist/cli.js status <address>` (from `cli/` after
  `npm install && npm run build`)
  New: `--address <addr>` works with no command (means `status`), after
  `status`, or after `upgrade` (`cli/src/args.ts`, pure parser, 7 new
  vitest cases in `cli/test/args.test.ts`).
- The CLI never sends a secret anywhere: it reads a key file on the
  device only, never takes a mnemonic (the decision doc's "reads the
  mnemonic locally" is shorthand — recovery from a mnemonic is the
  wallet's job, not this CLI's; see `cli/README.md`), and its only
  network traffic is testnet reads + the rotation broadcast itself.
- **Clean-install end-to-end test NOT RUN yet** (see "Not verified"
  below): the published install command from a clean
  directory on Diana testnet, after publishing. Do not claim it works
  until that run exists.

### 3. Record: QoreX signArbitrary (Pattern A), signed on chain
- Contract: `RekeyRegistry.recordWithSignature(account, newKeyHash,
  signature)` (`contracts/src/RekeyRegistry.sol`).
  - Rebuilds the record text `rekey:record|<0x address>|<0x
    keccak256(current pubkey)>` itself (`recordData`, pure) and the
    QoreX-prefixed bytes `qorechain-msg-v1|qorechain-diana| + text`
    (`prefixedRecordData`, pure).
  - Requires: current key proven (same gate as `record()`); `newKeyHash`
    == keccak256 of the CURRENT public key; 4627-byte signature;
    `pqcVerify(pubkey, sig, prefixed)` == true (new `PqcStatus.verify`,
    precompile `0x...0a01`).
  - `verifyRecord(...)` view for the relayer / page pre-flight.
  - `RecordSigned` event alongside the existing `Upgraded` event.
  - Replay: the same valid signature re-records the same account; the
    counter counts distinct accounts, so a replay cannot inflate it. A
    signature for another account / another hash / stale key (after a
    second rotation) reverts.
  - The unsigned `record(address)` is UNCHANGED — the deployed, live
    path keeps working.
- Forge tests: `contracts/test/RekeyRegistrySigned.t.sol` (15 tests) +
  `MockPqcVerify.sol`. The mock returns true only for the exact
  (pubkey, signature, prefixed-message) triple the test sets — it pins
  the contract logic, NOT ML-DSA maths. The maths is proven on chain by
  the ProbeVerifier fixture (`test_realFixtureShapePinsLengths` reads
  `probes/signarbitrary-prefix-fixture.json` and pins the real 2592-byte
  key / 4627-byte signature / exact prefix; `foundry.toml` grants read
  access to `../../probes` for that one file).
- Web: `web/src/lib/record.ts` (record text, refusal detection +
  update-QoreX message, signature normalisation, relayer client) +
  `RecordPanel` + `requestSignArbitrary` in `web/src/lib/wallet.ts`.
  A refusal shows the human message; the rest of the page keeps working.

### 4. signArbitrary — VERIFIED LIVE (day-1 probe A, 29 Nov 2026)
- Resolved: the docs said the capability exists from extension 0.4.0,
  but `@qorechain/qorex-types@0.1.0` (installed) says "Present but
  refused in current builds: rejects with 'QoreX: signArbitrary not yet
  supported'" (`signArbitrary(...): Promise<never>`) — those types are
  STALE. Probe A called `window.qorex.native.signArbitrary(
  'qorechain-diana', <native qor1>, <data>)` on a native coin-118
  account and got a 4,627-byte ML-DSA-87 signature, verified three ways
  including on-chain pqcVerify = TRUE (tx
  B181F4AC85307AACD9699C1A3942A4A0961A599A24D03E9E4099D914AC46E51D).
- The panel now says "Verified live" and a refusal means an outdated
  QoreX build (update-QoreX message), not a gated step.
- Return shape (verified live 29 Nov 2026, native AND coin-60 signers):
  signArbitrary returns the hybrid object `{ signatureType:
  'ml-dsa-87-hybrid', classical, pq, pub_key, signature }`. The record
  takes `pq.signature` (base64, 4,627 bytes) — never the top-level
  `signature` field, which is the 64-byte classical signature (that is
  the trap a neighbouring flow hit). A coin-60 account's `pq.signature`
  passes on-chain pqcVerify = TRUE once its ML-DSA-87 key is registered
  (tampered message = FALSE), so no account is refused for being
  coin-60; a 64-byte-only answer (signing key with no registered
  ML-DSA-87 key) is refused with guidance instead of being submitted.

### 5. Relayer — decision
- **Separate Render web service** `rekey-record-relayer`
  (`server/relayer.mjs`, `server/relayer-render.yaml`,
  `server/RELAYER.md`); the read proxy stays GET-only and cannot submit.
- Key (`RELAYER_PRIVATE_KEY`) in Render env only (`sync: false`),
  never in the repo/page/logs. Funded Diana EVM key; pays the gas.
- Pre-flights every request with `verifyRecord` (eth_call); a missing
  function on the old registry is a 502 "redeploy pending". The
  unsigned path (`POST /record-unsigned`, 30 Nov 2026) pre-flights
  `record` itself instead — a revert is a 400, key not proven now.
- Can censor, never forge (the contract verifies the signature).
- 10 POSTs/min per IP, 64 KB body cap, `POST /record` +
  `POST /record-unsigned` + `GET /health`.

### QoreX's own rotate screen — CONFIRMED (correction 29 Nov 2026)
- CORRECTION (29 Nov 2026): the outside-user simulation (see
  `~/workspace/qorechain-friend/outside-user-sim-rekey-2026-11-29.md`
  §6) SAW the button in the QoreX popup home menu — **"Rotate
  post-quantum key"** — in two separate fresh wallets, and it has
  since been clicked through end to end in the same sim (29 Nov 2026
  ~21:35 EET): the rotate screen requires a second tap ("Tap again to
  rotate the key"), then broadcasts the rotation — R2 rotation tx
  `11259680A9FB969D0073F00B3F89FEA7E3C51296686C5937567673DFD2C14686`,
  height 10986192, on-chain key changed, still possessionProven=true
  (see README.md live-state table + `docs/EVIDENCE.md`).
- History: the decision doc listed it as an alternative "if the day-1
  probe confirms it exists", and probes A–D never covered it
  (signArbitrary, EVM send, MsgRevoke, feegrant). That gap is closed by
  the outside-user sim above, not by a probe — and the site's upgrade
  panel still carries the old "unconfirmed" wording, which is now stale
  next to the confirmed record.

## Redeploy checklist — DONE 29 Nov 2026 (v2)

The old deployed Registry (`0x0501e1b9c7c28525f759ce6568bdbf1d42ba3345`) did
NOT have `recordWithSignature`. Redeployed the same day:

- [x] Deployed the new `RekeyRegistry` (script
      `cli/scripts/redeploy-registry.mjs`): address
      `0xbe6ee0e5d274498f57b4673ad27a9e0bf3b940dd`, deploy tx
      `0x63a37cb363b4bf856ee185a7eedfc76fcde3012d69f39699a6c8405d759eb812`,
      block 10955915, gas 906,669. Live code byte-identical to the fresh
      forge build (3,947 bytes). Live probes: `record(legacy)` reverted
      on chain (tx `0xd05b70cb…`, block 10955917, counter stayed 0);
      `record(proven)` succeeded (tx `0x2f629da4…`, block 10955920,
      counter 0 → 1); `verifyRecord` false / `recordWithSignature`
      reverts on a bad signature. Full record: `docs/EVIDENCE.md`.
- [x] Updated `web/src/config.ts` `REGISTRY_ADDRESS` (+ deploy tx/block,
      `RECORD_TX`/`RECORD_BLOCK`, snapshot fallback) and the deployment
      tables in `contracts/README.md`, `docs/EVIDENCE.md`, `README.md`,
      plus both `snapshot.json` copies.
- [x] Deploy the relayer (Render service `rekey-record-relayer`,
      `https://rekey-record-relayer.onrender.com`, starter plan, id
      `srv-dc5svpnf3r2c73856v80`): `REGISTRY_ADDRESS` (v2) +
      `RELAYER_PRIVATE_KEY` (seed-derived deployer key, testnet only)
      set in the dashboard via the Render API. Verified live:
      `/health` ok, bad-signature `/record` → 400 from the chain
      pre-flight. See `server/RELAYER.md`.
- [x] Set Vercel wiring: `/record-relay/*` rewrite in `web/vercel.json`
      to the relayer (no `VITE_RELAYER_URL` needed).
- [ ] Live `eth_call` `verifyRecord` against the new registry, then a
      live signed record for a team-owned proven account (the only proven
      account so far is not owned by the test wallet, so no end-to-end
      record has been run yet).
- [ ] Publish `@qorechain/rekey-cli` to npm (needs `@qorechain` org
      access), then run the clean-install test end to end.

## Not verified by this change (blocked — see below)

- `forge test` (new: 15 signed-record tests; existing suite 25).
- `npm test` in `cli/` (31 existing + 7 new parser tests), `web/`
  (vitest incl. new `record.test.ts`), `server/` (proxy + new
  relayer tests; `ethers` dep added for the relayer runtime).
- `npm run build` (web) + Playwright (`web/e2e/wallet.spec.ts`
  rewritten for the Record-only flow; 7 specs).
- Clean-install end-to-end test on Diana (needs the npm publish first).
- Live `eth_call` against the new registry (needs the redeploy first).
- No git commits were made by this change (see below).

Why: the runtime blocked shell execution for this session after an
execution-risk check on a directory listing (git / package-manager /
test commands inside the repo were not run). All code above is written
and self-reviewed in source; the parent must run the commands below in
a trusted shell (or explicitly authorise this agent to run them) before
anything is claimed green or committed.

```sh
cd ~/workspace/qorechain-friend/rekey/contracts && forge test
cd ../cli && npm test && npm run build
cd ../web && npm test && npm run build && npm run test:e2e
cd ../server && npm install && npm test
```

Commits (when green, as goat-dev8
<246204126+goat-dev8@users.noreply.github.com>, medium-sized):
1. contracts: signed record + tests
2. cli: scoped install name + --address
3. web: Record-only connect + RecordPanel + record lib/tests/e2e
4. server: relayer + docs (this file + RELAYER.md + READMEs)

## Honesty table

| Claim | Label | Evidence |
|---|---|---|
| `rekey` taken on npm (0.9.0, 2014) | LIVE | npm registry read 29 Nov 2026 |
| `@qorechain/rekey-cli` not published | LIVE | registry 404, 29 Nov 2026 |
| Signed record verifies on chain | UNIT-TESTED, RUN PENDING | forge tests written, not run |
| Record via live QoreX signature | VERIFIED (probe A, 29 Nov 2026) | 4,627-byte ML-DSA-87 sig, on-chain pqcVerify TRUE, tx B181F4AC8…; end-to-end record still needs a team-owned proven account |
| QoreX rotate screen exists | CONFIRMED (clicked through) | QoreX home menu lists a "Rotate post-quantum key" button — captured in the outside-user sim (R2 wallet, 29 Nov 2026); clicked through end to end the same day (~21:35 EET): rotation tx 11259680A9…, height 10986192 (see README.md) |
| Relayer design / key in env only | LIVE | `rekey-record-relayer.onrender.com` — `/health` ok, bad-signature `/record` → 400 from the chain pre-flight (29 Nov 2026); key in Render env only |
| CLI sends no secret anywhere | CODE (reviewed) | key-file only, no mnemonic input |
| Tests green / Vercel READY | NOT VERIFIED | runs blocked (see above) |
