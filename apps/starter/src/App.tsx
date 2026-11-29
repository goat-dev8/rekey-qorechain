import { useMemo, useState } from "react";

import { createClient, type QoreChainClient } from "@qorechain/sdk";
import type { QorexSignAndBroadcastResult } from "@qorechain/qorex-types";

import {
  connectQorex,
  explorerTxUrl,
  sendHybridSelfSend,
} from "./qorex";

// Endpoints come from Vite env vars (VITE_-prefixed), with localhost defaults so
// the app runs out of the box against a local node. Override in `.env`.
const REST_URL = import.meta.env.VITE_QORE_REST_URL ?? "/lcd";
const EVM_RPC_URL =
  import.meta.env.VITE_QORE_EVM_RPC_URL ?? "http://localhost:8545";

interface Balance {
  denom: string;
  amount: string;
}

export function App(): JSX.Element {
  // One client for the app's lifetime.
  const client: QoreChainClient = useMemo(
    () =>
      createClient({
        network: "testnet",
        endpoints: { rest: REST_URL, evmRpc: EVM_RPC_URL },
      }),
    [],
  );

  const [address, setAddress] = useState("");
  const [balances, setBalances] = useState<Balance[] | null>(null);
  const [tokenomics, setTokenomics] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // QoreX — added by Rekey (see src/qorex.ts): connect the wallet, then send
  // one hybrid-signed transaction (a 0.01 QOR self-send) through it.
  const [qorexAddress, setQorexAddress] = useState<string | null>(null);
  const [hybridTx, setHybridTx] =
    useState<QorexSignAndBroadcastResult | null>(null);
  const [hybridBusy, setHybridBusy] = useState(false);

  async function handleConnectQorex(): Promise<void> {
    setError(null);
    setHybridBusy(true);
    try {
      setQorexAddress(await connectQorex());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHybridBusy(false);
    }
  }

  async function handleHybridSend(): Promise<void> {
    if (!qorexAddress) {
      setError("Connect QoreX first.");
      return;
    }
    setError(null);
    setHybridTx(null);
    setHybridBusy(true);
    try {
      setHybridTx(await sendHybridSelfSend(qorexAddress));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setHybridBusy(false);
    }
  }

  async function loadBalance(): Promise<void> {
    setError(null);
    setBalances(null);
    if (!address.trim()) {
      setError("Enter an address first.");
      return;
    }
    setLoading(true);
    try {
      const res = await client.rest.getAllBalances(address.trim());
      setBalances(res.balances as Balance[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function loadTokenomics(): Promise<void> {
    setError(null);
    setTokenomics(null);
    setLoading(true);
    try {
      const overview = await client.qor.getTokenomicsOverview();
      setTokenomics(JSON.stringify(overview, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      style={{
        fontFamily: "system-ui, sans-serif",
        maxWidth: 720,
        margin: "2rem auto",
        padding: "0 1rem",
        lineHeight: 1.5,
      }}
    >
      <h1>QoreChain dApp</h1>
      <p style={{ color: "#555" }}>
        Network: <code>{client.network.name}</code> (
        <code>{client.network.chainId ?? "n/a"}</code>) &middot; REST:{" "}
        <code>{REST_URL}</code>
      </p>

      <section style={{ marginTop: "1.5rem" }}>
        <h2>Native balance</h2>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="qor1…"
            style={{ flex: 1, padding: "0.5rem" }}
            aria-label="QoreChain address"
          />
          <button onClick={loadBalance} disabled={loading}>
            Get balance
          </button>
        </div>
        {balances && (
          <ul>
            {balances.length === 0 && <li>(no balances)</li>}
            {balances.map((b) => (
              <li key={b.denom}>
                {b.amount} {b.denom}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section style={{ marginTop: "1.5rem" }}>
        <h2>Tokenomics overview</h2>
        <button onClick={loadTokenomics} disabled={loading}>
          Read qor_getTokenomicsOverview
        </button>
        {tokenomics && (
          <pre
            style={{
              background: "#f5f5f5",
              padding: "1rem",
              overflowX: "auto",
              borderRadius: 6,
            }}
          >
            {tokenomics}
          </pre>
        )}
      </section>

      <section style={{ marginTop: "1.5rem" }}>
        <h2>QoreX — hybrid transaction</h2>
        <p style={{ color: "#555" }}>
          Connect QoreX, then send one hybrid-signed transaction through it: a
          0.01 QOR self-send, so no funds leave your account. QoreX adds the
          secp256k1 + ML-DSA-87 layers and broadcasts; the result reports{" "}
          <code>shield</code>, which must read <code>shielded</code>.
        </p>
        {!qorexAddress ? (
          <button onClick={handleConnectQorex} disabled={hybridBusy}>
            Connect QoreX
          </button>
        ) : (
          <>
            <p>
              Connected: <code>{qorexAddress}</code>
            </p>
            <button onClick={handleHybridSend} disabled={hybridBusy}>
              Send 0.01 QOR to myself (hybrid-signed)
            </button>
          </>
        )}
        {hybridTx && (
          <ul>
            <li>
              tx:{" "}
              <a
                href={explorerTxUrl(hybridTx.txHash)}
                target="_blank"
                rel="noreferrer"
              >
                {hybridTx.txHash}
              </a>
            </li>
            <li>code: {hybridTx.code}</li>
            {typeof hybridTx.height === "number" && (
              <li>block: {hybridTx.height}</li>
            )}
            <li>
              shield: <strong>{hybridTx.shield}</strong>
              {hybridTx.shield !== "shielded" &&
                " — not shielded, treat as an alert, not a success."}
            </li>
          </ul>
        )}
      </section>

      {error && (
        <p style={{ color: "#b00020", marginTop: "1rem" }} role="alert">
          {error}
        </p>
      )}
    </main>
  );
}
