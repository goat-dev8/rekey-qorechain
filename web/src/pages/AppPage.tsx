import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SAMPLE_LEGACY, SAMPLE_TOTAL, SNAPSHOT_CAPTURED_AT, SNAPSHOT_COUNT } from '../config';
import { readUpgradeCount } from '../lib/chain';
import { Tag } from '../components/bits';
import { Nav } from '../components/Nav';
import { StatusCheck, UpgradePanel } from '../components/StatusCheck';
import { WalletConnect } from '../components/WalletConnect';
import { Footer } from '../components/Closing';

export function AppPage() {
  const { address } = useParams();
  const [dismissed, setDismissed] = useState(false);
  const [connectedAddress, setConnectedAddress] = useState<string | null>(null);
  const countQ = useQuery({ queryKey: ['upgradeCount'], queryFn: readUpgradeCount, staleTime: 30_000, retry: 1 });
  const count = countQ.data ?? null;

  return (
    <>
      <Nav />
      <main className="rk-app" id="top">
        <div className="rk-wrap">
          <p className="rk-app__back"><Link to="/">← Back to the landing page</Link></p>
          <h1 className="rk-h1 rk-h1--sm">Check an address.</h1>
          <p className="rk-lead">
            One read from the chain: is the key registered, which algorithm,
            how long is the public key, and was possession proven?
          </p>

          {!dismissed && (
            <div className="rk-starthere" data-testid="start-here">
              <p><strong>One minute, start to finish</strong></p>
              <ol>
                <li>1. Connect QoreX (EVM or native lane). No secret ever leaves your device.</li>
                <li>2. Read your live key status below — registered, algorithm, key length, possession proven. That is the whole check.</li>
                <li>3. Know your next step: proven means done; anything else means rotate in QoreX or the CLI — this page never asks for a secret.</li>
              </ol>
              <button type="button" className="rk-linklike" onClick={() => setDismissed(true)}>Dismiss</button>
            </div>
          )}

          <WalletConnect onConnected={setConnectedAddress} onDisconnected={() => setConnectedAddress(null)} />

          <StatusCheck initialAddress={address ?? ''} connectedAddress={connectedAddress ?? ''} />

          <section className="rk-app__counter" aria-label="Registry counter">
            <h2>Accounts upgraded</h2>
            {countQ.isPending ? (
              <>
                <p className="rk-app__counter-num" data-testid="registry-counter">Reading…</p>
                <p>Reading the counter from RekeyRegistry — no number is claimed until it answers.</p>
              </>
            ) : count !== null ? (
              <>
                <p className="rk-app__counter-num" data-testid="registry-counter">
                  {count.toLocaleString('en-US')}
                </p>
                <p><Tag kind="LIVE" title="Read from RekeyRegistry on chain" /> Distinct accounts recorded as upgraded.</p>
              </>
            ) : (
              <>
                <p className="rk-app__counter-num" data-testid="registry-counter">
                  {SNAPSHOT_COUNT.toLocaleString('en-US')}
                </p>
                <p><Tag kind="SNAPSHOT" title={`Recorded snapshot, captured ${SNAPSHOT_CAPTURED_AT}`} /> Distinct accounts recorded as upgraded.</p>
                <p className="rk-note">The live counter could not be read on this visit — the snapshot value above, labelled, not a live number.</p>
              </>
            )}
            <p className="rk-note">
              Recorded sample: {SAMPLE_LEGACY} of {SAMPLE_TOTAL} recent signers held a
              legacy key (2026-11-28). Snapshot captured {SNAPSHOT_CAPTURED_AT}.
            </p>
          </section>

          <section aria-label="How to upgrade">
            <h2 className="rk-h2">How to upgrade</h2>
            <UpgradePanel />
          </section>

          <section className="rk-faq" aria-label="Questions">
            <h2 className="rk-h2">Questions a sceptic asks.</h2>
            <details>
              <summary>Why can&rsquo;t this page rotate the key for me?</summary>
              <p>Rotation is dual-signed by the old and new keys and hybrid-signed by the old key. Only the holder of the old secret can do it, and QoreX refuses key management from a website. A page that could replace your key would be a theft vector.</p>
            </details>
            <details>
              <summary>What does rotation break?</summary>
              <p>It closes any open EVM window and deletes any EIP-7702 consent. Re-open the window and re-grant consent afterwards. The address itself does not change.</p>
            </details>
            <details>
              <summary>What if the old key is lost?</summary>
              <p>Then the account cannot be upgraded by anyone — the old key must sign. Say so plainly to the holder; there is no recovery path through Rekey.</p>
            </details>
            <details>
              <summary>Can someone fake the counter?</summary>
              <p>No. The registry reads pqcKeyStatus itself and counts only registered ML-DSA-87 keys with possessionProven true and a 2,592-byte public key. Self-report is impossible by design.</p>
            </details>
            <details>
              <summary>Is this mainnet?</summary>
              <p>No. Testnet only — qorechain-diana, EVM chain id 9800. Nothing here claims mainnet status.</p>
            </details>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
