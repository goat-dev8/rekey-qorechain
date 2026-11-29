# Rekey REST proxy

Tiny read-only GET proxy so the browser web app can read QoreChain testnet
REST and RPC endpoints that send **no CORS headers**
(`api-testnet.qore.host`, `rpc-testnet.qore.host`). The EVM endpoint
(`evm-testnet.qore.host`) is CORS-ok, so the web app talks to it directly
and never uses this proxy for EVM reads.

It exists ONLY for that CORS gap. No backend is needed otherwise — the
chain is the backend.

> The signed-record relayer is a SEPARATE service, not part of this
> proxy: `relayer.mjs` + `RELAYER.md` + `relayer-render.yaml`. This proxy
> stays GET-only and can never submit a transaction.

## Run locally

```sh
npm start          # listens on :3000 (PORT env overrides)
npm test           # 10 tests, incl. one live proxied read + XFF rate-limit test
```

## Endpoints

| Route | Upstream |
|---|---|
| `GET /health` | itself — `{ ok: true }` |
| `GET /rest/*` | `https://api-testnet.qore.host/*` |
| `GET /rpc/*` | `https://rpc-testnet.qore.host/*` |

Allow-lists (anything else → 403, non-GET → 405):

- `/rest/*`: only `/qorechain/...` and `/cosmos/...` prefixes.
- `/rpc/*`: only `status`, `health`, `block`, `blockchain`, `tx`,
  `abci_query`, `validators`, `net_info`. Broadcast endpoints are
  deliberately **not** proxied — this proxy can never submit a transaction.

## Safety

- GET only. No request bodies are read or forwarded. No keys, no secrets,
  no auth of any kind is handled.
- Per-client rate limit: 60 requests/minute by default
  (`RATE_LIMIT_PER_MINUTE` env), 429 with `Retry-After: 60`. The limit is
  keyed by the client IP from `X-Forwarded-For` (see `rateLimitKey` in
  `server.mjs`): behind Render the socket address is the shared Render
  router IP, so keying on it would put every user in one bucket.
- 15 s upstream timeout, 5 MB response cap.
- Responses carry `Access-Control-Allow-Origin: *` (the data is public
  chain state) and `Cache-Control: public, max-age=5`.

## Deploy on Render

Option A — Blueprint (this repo contains `render.yaml` in `server/`):

1. In Render: New → Blueprint, point it at the repo, it picks up
   `server/render.yaml` (service `rekey-rest-proxy`, Node 24, free plan).
2. Note the service URL, e.g. `https://rekey-rest-proxy.onrender.com`.
3. Point the web app's REST base at it (`/rest/...` paths stay the same).

Option B — manual web service:

1. New → Web Service, same repo, root directory `server`.
2. Build command `npm install`, start command `npm start`.
3. Environment: `NODE_VERSION=24`, `RATE_LIMIT_PER_MINUTE=60`.
4. Health check path `/health`.

Option C — Docker (`Dockerfile` in `server/`): build and run anywhere
with `docker build -t rekey-rest-proxy . && docker run -p 3000:3000
rekey-rest-proxy`.

## Verify a deployment

```sh
curl https://<your-service>/health
# {"ok":true,"service":"rekey-rest-proxy"}
curl "https://<your-service>/rest/qorechain/pqc/v1/protocol_features" | head -c 300
curl -i https://<your-service>/rest/admin/x   # expect 403
```

## Live check (local)

```sh
PORT=3101 node server.mjs &
curl -s http://127.0.0.1:3101/rest/qorechain/pqc/v1/account/qor19ertczyd0ytget4ajvsm6hldct96r97ta57mjy | head -c 200
# {"found":true,"account":{"address":"qor19ertczyd0ytget4ajvsm6hldct96r97ta57mjy",...
```
