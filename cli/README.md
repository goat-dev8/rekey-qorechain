# Rekey companion CLI

Local companion for upgrading a post-quantum key on QoreChain testnet
(**qorechain-diana** only, EVM chain id 9800). The web app never sees a
secret: this CLI runs on the user's own device and holds the old key there.

## What it does

- `rekey status <address>` — read-only. Prints `pqcKeyStatus` (the
  precompile 4-tuple: registered, algorithmId, pubkey, possessionProven) via
  `eth_call`, plus the REST account fields (`possession_proven`,
  `algorithm_id`, `key_type`, `classical_key_source`), authz grants, EVM
  window and EIP-7702 consent — each with its source and block height.
- `rekey upgrade <address> --old-key <file> --new-key-out <file>` — rotates
  the account's ML-DSA-87 key to a fresh key. Same address. Dry-run by
  default; `--execute` broadcasts. Requires typing `ROTATE`.

## Install

No install needed (Node 24+):

```sh
npx @qorechain/rekey-cli --address qor1…
# Read-only status for that address. Same as `rekey status <address>`.
```

Package name: **`@qorechain/rekey-cli`**. Plain `rekey` is taken on npm
by an unrelated package (`rekey@0.9.0`, 2014, forbesmyester — verified
against the npm registry 29 Nov 2026), so the scoped name is the install
name. `@qorechain/rekey-cli` returned 404 from the registry on the same
day (not published) — publishing it still needs access to the
`@qorechain` npm org, which is a pending decision (see
`../docs/PART_B.md`). Until it is published, `npx` above fails with
404 and the local install below is the way to run it.

Local install from this repo:

```sh
cd cli
npm install
npm run build
npm test        # 31 unit tests + the --address parser tests, no network needed
```

Node 24+. The binary is `rekey` (`node dist/cli.js`).

## Usage

```sh
# Read-only status for any address (qor1... or 0x...) — also the npx form:
npx @qorechain/rekey-cli --address qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz
node dist/cli.js status qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz

# Dry-run a rotation (builds + dual-signs, broadcasts nothing)
node dist/cli.js upgrade <address> --old-key ./old-key.json --new-key-out ./new-key.json

# Broadcast it (typed confirmation required)
node dist/cli.js upgrade <address> --old-key ./old-key.json --new-key-out ./new-key.json --execute
# ... type ROTATE at the prompt, or pass --confirm ROTATE non-interactively
```

## Key file format

JSON, hex, no `0x` prefix:

```json
{
  "version": 1,
  "classical_private_key": "<64 hex chars, 32-byte secp256k1 key>",
  "pqc_secret_key": "<9792 hex chars, 4896-byte ML-DSA-87 secret key>",
  "pqc_public_key": "<5184 hex chars, 2592-byte ML-DSA-87 public key>"
}
```

The public key is stored because it is **not** recoverable from the
ML-DSA-87 secret key. The CLI verifies the stored public key equals the key
the chain has registered for the account before rotating, and refuses
otherwise.

## How a rotation works

1. Status is read from chain. Refuses unless the account is registered
   legacy (`possessionProven=false`, ML-DSA-87).
2. The old key file is loaded and matched against the registered key.
3. A fresh ML-DSA-87 keypair is generated from the OS CSPRNG. Degenerate
   keys and a new key equal to the old key are refused.
4. The **new key file is written with mode 0600 before anything is sent**.
   It keeps the same classical key — rotation replaces only the
   post-quantum key; the classical key is the account identity.
5. Both keys dual-sign the domain-separated bytes
   `qorechain-pqc-rotate-v1|<chainId>|<algorithmId>|<account>|<oldHex>|<newHex>`;
   both signatures (4627 bytes each) are verified locally, then
   `MsgRotatePQCKey` is built.
6. Dry-run stops here. `--execute` requires the typed confirmation
   (`ROTATE`), then broadcasts the hybrid-signed transaction (old key) and
   prints the tx hash + explorer link.

Sizes enforced before sending: public key 2592 bytes, secret key 4896
bytes, signature 4627 bytes.

## Threat model — what the CLI can and can't do

- **Can:** rotate a key only for the holder of the old secret key. The
  rotation is dual-signed (old + new) and hybrid-signed by the old key;
  nobody without the old secret can rotate the account.
- **Can't:** rotate through authz/delegation — the chain refuses
  `MsgRotatePQCKey` inside `MsgExec` at any depth, so no agent or delegate
  can rotate for the owner. This CLI never attempts it.
- **Can't:** rotate a key whose old secret is lost. If the old key is not
  on the user's device, nobody can upgrade the account. Say so, don't
  work around it.
- **Can't:** rotate to a previously used key — the chain refuses it
  (replay guard). The CLI generates a fresh random key every time and
  refuses a new key equal to the current one; the chain enforces the full
  history check.
- **Side effects (warned before every live rotation):** rotation closes
  any open EVM window and deletes any EIP-7702 consent. The status command
  shows both before you rotate.
- **Secrets:** never printed, never logged, never read from argv (no
  mnemonic input exists in this CLI at all — recovery from a mnemonic is a
  wallet's job, not this CLI's). The only secret-adjacent output is a
  16-hex-char SHA-256 fingerprint of a *public* key. Key files are
  written 0600 and are git-ignored (`*.key.json`, `*.new-key.json`).

## Verified SDK helpers (read from the installed packages, not assumed)

- `@qorechain/sdk` 0.14.0: `rotationSignBytes(chainId, algorithmId,
  account, oldPub, newPub)`, `rotatePqcKeyMsg({sender, oldPublicKey,
  newPublicKey, oldSignature, newSignature})`,
  `signAndBroadcastHybrid(...)`, `qorechainRegistry()`,
  `directSignerFromPrivateKey(...)`, `canonicalAccount(...)`,
  `isDegeneratePqcPublicKey(...)`.
- `@qorechain/pqc` 0.2.3: `mldsa87.keygen(seed?)`, `.sign(secretKey,
  message)`, `.verify(publicKey, message, signature)`.
- `@qorechain/qoresign` 0.2.0: `isDegeneratePqPublicKey`,
  `resolveSignBytesVersion` (used inside the SDK's hybrid builder).

No hand-rolled protobuf fallback was needed: the SDK rotation helper
exists. If it ever disappears, the fallback is `MsgRotatePQCKey` encoded
with the same field layout (sender, oldPublicKey, newPublicKey,
oldSignature, newSignature) under type URL
`/qorechain.pqc.v1.MsgRotatePQCKey`.

## Live verification (testnet, recorded)

Live test script: `scripts/live-test.mjs` — creates a throwaway account,
funds it, registers its key without proof of possession, then runs the real
CLI (`status` → `upgrade --execute` → `status`). Run:

```sh
node scripts/live-test.mjs   # funds from the test account in $REKEY_ENV_FILE
```

Recorded run, 29 Nov 2026 (all testnet, throwaway account
`qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu`):

| Step | Tx hash |
|---|---|
| Fund (2 QOR) | `F8A72E11B0903334050EB18D2BE4D3522F791B153EBB6AFE5BD5FC0F1603E78F` |
| Legacy registration (no PoP) | `B639A1097716D2368F67EC3357C1C6A9072DE3F8FF2120DAC80EE9A303F9AF70` |
| Rotation | `322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D` |

Rotation receipt: code 0, height 10940416, gas used 437189 / 600000,
events include `pqc_key_rotated`. Status after: `possession_proven=true`,
new key fingerprint `sha256…3fbb011c27e9d3a3`. Explorer:
`https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D`

Live `status` also verified against a real legacy account
(`qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz`, `possession_proven=false`)
and a real proven account
(`qor19ertczyd0ytget4ajvsm6hldct96r97ta57mjy`, `possession_proven=true`).

## Deploy scripts (testnet)

`scripts/stage1-reclaim.mjs` → `stage2-funder-setup.mjs` →
`stage3-deploy-verify.mjs` → `stage4-p03-p04.mjs` ran the deployment
end to end on 29 Nov 2026 (reclaim funds, register/open the deployer's
EVM window, deploy both contracts, live `record()` / `PopGate` tests,
P0.3 + P0.4 probes). They read the deployer seed from `$REKEY_ENV_FILE`
(default `~/workspace/user/files/env.txt`) at runtime and never print it.
Results: [`../docs/EVIDENCE.md`](../docs/EVIDENCE.md).

Notes from the live run: the funded test account is eth-native, so funding
had to sign through `EthNativeSigner` (a plain secp256k1 direct signer is
refused with "pubKey does not match signer address"); and the legacy
registration must be built without passing `rest` to the SDK helper, or the
helper signs a proof of possession itself and the account registers proven.
Both are documented in `scripts/live-test.mjs`.
