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
