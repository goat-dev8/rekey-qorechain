import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SNAPSHOT_CAPTURED_AT, SNAPSHOT_COUNT } from '../config';
import { readUpgradeCount } from '../lib/chain';
import { Tag } from '../components/bits';
import { Nav } from '../components/Nav';
import { StatusCheck, UpgradePanel } from '../components/StatusCheck';
import { Footer } from '../components/Closing';

export function AppPage() {
  const { address } = useParams();
  const [dismissed, setDismissed] = useState(false);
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
            One chain read: registered, algorithm, key length, possession proven.
          </p>

          {!dismissed && (
            <div className="rk-starthere" data-testid="start-here">
              <p><strong>One minute, start to finish — no wallet needed</strong></p>
              <ol>
                <li>Paste an address — no wallet, no secret.</li>
                <li>Read the key status below.</li>
                <li>Proven? Done — record it below if it is yours. Anything else? Rotate with the CLI.</li>
              </ol>
              <button type="button" className="rk-linklike" onClick={() => setDismissed(true)}>Dismiss</button>
            </div>
          )}

          <StatusCheck initialAddress={address ?? ''} />

          <section className="rk-app__counter" aria-label="Registry counter">
            <div className="rk-app__counter-head">
              <h2>Accounts upgraded</h2>
              {countQ.isPending ? null
                : count !== null
                  ? <Tag kind="LIVE" title="Read from RekeyRegistry on chain" />
                  : <Tag kind="SNAPSHOT" title={`Recorded snapshot, captured ${SNAPSHOT_CAPTURED_AT}`} />}
            </div>
            {countQ.isPending ? (
              <>
                <p className="rk-app__counter-num" data-testid="registry-counter">Reading…</p>
                <p>Distinct accounts recorded as upgraded.</p>
              </>
            ) : count !== null ? (
              <>
                <p className="rk-app__counter-num" data-testid="registry-counter">
                  {count.toLocaleString('en-US')}
                </p>
                <p>Distinct accounts recorded as upgraded.</p>
              </>
            ) : (
              <>
                <p className="rk-app__counter-num" data-testid="registry-counter">
                  {SNAPSHOT_COUNT.toLocaleString('en-US')}
                </p>
                <p>Distinct accounts recorded as upgraded.</p>
                <p className="rk-note">The live counter could not be read on this visit — snapshot value, labelled.</p>
              </>
            )}
          </section>

          <section aria-label="How to upgrade">
            <h2 className="rk-h2">How to upgrade</h2>
            <UpgradePanel />
          </section>

          <section className="rk-faq" aria-label="Questions">
            <h2 className="rk-h2">{'Questions a\u00a0sceptic asks.'}</h2>
            <details>
              <summary>Why can&rsquo;t this page rotate the key for me?</summary>
              <p>Only the old key&rsquo;s holder can rotate — the rotation message is signed by both the old and the new key (dual-signed), and the transaction itself is hybrid-signed by the old key — and QoreX refuses key management from a website. A page that could replace your key would be a theft vector.</p>
            </details>
            <details>
              <summary>What does rotation break?</summary>
              <p>It closes any open EVM window and deletes any EIP-7702 consent. Re-open the window and re-grant consent afterwards. The address itself does not change.</p>
            </details>
            <details>
              <summary>What if the old key is lost?</summary>
              <p>Then nobody can upgrade the account — the old key must sign. There is no recovery path through Rekey.</p>
            </details>
            <details>
              <summary>Can someone fake the counter?</summary>
              <p>No. The unsigned record reads pqcKeyStatus and counts only registered ML-DSA-87 keys with possessionProven true and a 2,592-byte public key. The signed record also requires the key itself to have signed the record text, verified on chain with pqcVerify.</p>
            </details>
            <details>
              <summary>Is this mainnet?</summary>
              <p>No — testnet only (qorechain-diana, chain id 9800).</p>
            </details>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
