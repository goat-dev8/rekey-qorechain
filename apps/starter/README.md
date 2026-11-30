# QoreChain full-stack web starter

A minimal [Vite](https://vitejs.dev) + React + TypeScript dApp that uses
[`@qorechain/sdk`](https://github.com/qorechain/qorechain-sdk) to:

- connect to QoreChain testnet (`createClient`),
- read a native balance for an address you enter, and
- read the tokenomics overview (`qor_getTokenomicsOverview`).

## Prerequisites

- **Node.js >= 20**.
- A reachable QoreChain **REST** endpoint (`VITE_QORE_REST_URL`) for balances and
  an **EVM JSON-RPC** endpoint (`VITE_QORE_EVM_RPC_URL`) for the `qor_*`
  namespace. Both default to localhost. Point them at a testnet
  (`qorechain-diana`) or mainnet (`qorechain-vladi`) node, or a local node.

## Setup & run

```sh
pnpm install
cp .env.example .env   # the scaffolder already does this for you
pnpm dev               # http://localhost:5173
```

Configure endpoints in `.env` (only `VITE_`-prefixed vars are exposed to the
browser):

| Variable               | Purpose                | Default                 |
| ---------------------- | ---------------------- | ----------------------- |
| `VITE_QORE_REST_URL`     | Native REST (balances) | `https://api-testnet.qore.host` |
| `QORE_REST_PROXY_TARGET` | Where `/lcd` goes (fallback proxy) | `https://api-testnet.qore.host` |
| `VITE_QORE_EVM_RPC_URL`  | EVM JSON-RPC (`qor_*`) | `https://evm-testnet.qore.host` |

Since 28 November 2026 the public testnet endpoints send
`Access-Control-Allow-Origin: *`, so the browser reads the chain directly.
The Vite dev and preview servers still proxy `/lcd` (see `vite.config.ts`)
as a fallback for endpoints that do not allow the origin.

## Build / type-check

```sh
pnpm typecheck   # tsc --noEmit
pnpm build       # type-check + vite build
```

## QoreX — hybrid transaction (added by Rekey)

The generated template only reads. Rekey added the two things the Quantum
Pass asks for, in `src/qorex.ts` and the "QoreX — hybrid transaction" section
of `src/App.tsx`:

1. **Connect QoreX** — `getQorexNative()` from `@qorechain/qorex-types`,
   `enable("qorechain-diana")`, then `getKey` for the connected qor1 address.
2. **Send one hybrid-signed transaction through QoreX** — a 0.01 QOR
   self-send (`MsgSend` from the account to itself, built with the SDK's
   `msg.bank.send`), submitted with `qorexSignAndBroadcast`. QoreX shows the
   message, sets the fee, adds the secp256k1 + ML-DSA-87 layers and
   broadcasts. The page shows the tx hash (linked to the explorer), the code,
   the block and the `shield` state — `shielded` is the only success; a
   `downgraded` result is shown as an alert, not a success.

Run it (`npm run dev`, open http://localhost:5173): connect QoreX on the
Diana testnet, click "Send 0.01 QOR to myself", approve in QoreX, and verify
the tx hash on https://explore.qore.network. The account needs a registered
ML-DSA-87 key first (QoreX registers it) and a little test QOR. No funds
leave the account — the send goes to itself.

## Live proof — hybrid self-send from this starter (30 Nov 2026, RECORDED)

Done live from the VM Chrome (`:9226`, QoreX, deployer
`qor1h8zf7qhme7k58y9z2h6kgaqsut3c6r2ge3svdz`): connect QoreX → "Send 0.01
QOR to myself" → approve in QoreX (sheet shows `Send
(/cosmos.bank.v1beta1.MsgSend)`, 10000 uqor to self, fee 0.06 QOR, gas
400000, memo `rekey-starter hybrid self-send`).

- Tx
  [`3637F3A83F3D9C39E5D055B96456EFA92BDE26CFD8C108F4A1E2C80B7370F98C`](https://explore.qore.network/tx/3637F3A83F3D9C39E5D055B96456EFA92BDE26CFD8C108F4A1E2C80B7370F98C),
  height **11014030**, code **0**, `shield: shielded` (page + REST agree).
- Verified on chain (`GET /cosmos/tx/v1beta1/txs/<hash>`): `MsgSend`
  self → self, 10000 uqor, memo `rekey-starter hybrid self-send`, fee
  60,000 uqor, gas wanted 400,000 / used 188,939. The tx carries the
  `/qorechain.pqc.v1.PQCHybridSignature` extension, `algorithm_id: 1`, with
  a full ML-DSA-87 signature — the hybrid layer is on chain, not just in
  the QoreX sheet.
- Spend: **0.06 QOR fee only** (deployer balance 4,213,286,500 →
  4,213,226,500 uqor; the 0.01 QOR went to itself). This replaces the
  unverified v2 claim of a starter tx (`15A545BB…` — no such tx exists on
  chain, `tx not found`); this hash came from this starter click.
- `upgradeCount()` is unaffected (still 4) — a self-send does not touch
  the registry.

## Signed-record proof for the deployer — BLOCKED, recorded exactly (30 Nov 2026)

Attempted the same day, after the send above. It cannot succeed for the
deployer account, at two independent gates — this is by design, not a
defect in the starter, the relayer, or QoreX:

1. **UI gate (live, first-hand):** the Rekey check page for the deployer
   (`rekey-app.vercel.app/check/0xB9c49f…`, block 11,014,055) reads
   `Possession proven: false — Not proven` and
   `Legacy key — registered without a proof of possession. PoP-gated apps
   refuse this account.` No RecordPanel renders (`data-testid="record-panel"`
   count 0, no "Sign the record with QoreX" button anywhere) — the panel
   renders only for a LIVE proven status (`StatusCheck.tsx`:
   `proven === true && source === 'live'`).
2. **Chain gate (live `eth_call`):** `verifyRecord(deployer,
   keccak256(current key) = 0xe9425352…, 4627-byte dummy signature)` returns
   `false`. The contract short-circuits on `possessionProven == false`
   (`RekeyRegistry.verifyRecord`); `recordWithSignature` would revert with
   `The key was registered without a proof of possession`. No signature —
   QoreX or otherwise — can pass it while the key stays legacy.

The only unblock is rotating the deployer key in QoreX (which flips
`possessionProven`), and that was deliberately NOT done: the deployer is
the demo's legacy account (`docs/EVIDENCE.md` — "Rotating it would destroy
the legacy demo"), and the earlier R2 finding says QoreX `signArbitrary`
keeps signing with the pre-rotation key after a rotation anyway. A signed
record for the deployer therefore needs a user decision to rotate the
deployer first. The signed-record path itself is proven live for a proven
account (R3, `docs/EVIDENCE.md`: `upgradeCount()` 2 → 3, tx `0x87300ad2…`).
Relayer `/health` was live at the time of the attempt.

## Using `@qorechain/sdk` before it is published

`@qorechain/sdk` is published to npm - once published, `pnpm install` just
works. Until then, scaffold with the CLI's `--local` flag to rewrite the
dependency to a `file:` link into the SDK monorepo, after building the workspace
packages:

```sh
# at the qorechain-sdk monorepo root
pnpm -r build
# then scaffold with --local
npx create-qorechain-dapp my-dapp --template fullstack-web --local
```
