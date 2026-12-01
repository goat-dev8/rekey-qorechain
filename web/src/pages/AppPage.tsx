import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Nav } from '../components/Nav';
import { StatusCheck, UpgradePanel } from '../components/StatusCheck';
import { FlowStepper, computeFlowSteps, type FlowInput } from '../components/flow';
import { ProofBand } from '../components/ProofBand';
import { APP_TABS, AppTabs, tabIdFromHash, type AppTabId } from '../components/Tabs';
import { Footer } from '../components/Closing';

/** First tab: a #hash wins; a /check/:address deep link opens the check
 *  tab (the visitor arrived to check an address); otherwise Overview. */
function initialTab(address: string | undefined): AppTabId {
  if (typeof window === 'undefined') return 'overview';
  return tabIdFromHash(window.location.hash) ?? (address ? 'check-key' : 'overview');
}

export function AppPage() {
  const { address } = useParams();
  const [dismissed, setDismissed] = useState(false);
  const [flow, setFlow] = useState<FlowInput>({ checked: false, reading: false, proven: null, hasStatus: false, registered: null });
  const [activeTab, setActiveTab] = useState<AppTabId>(() => initialTab(address));
  const flowRef = useRef(flow);
  // The check card reports its real state; the guard keeps the stepper
  // from re-rendering the page on every identical report.
  const onFlowState = useCallback((next: FlowInput) => {
    const prev = flowRef.current;
    if (prev.checked === next.checked && prev.reading === next.reading && prev.proven === next.proven && prev.hasStatus === next.hasStatus && prev.registered === next.registered) return;
    flowRef.current = next;
    setFlow(next);
  }, []);
  const steps = computeFlowSteps(flow);

  // Hash ↔ tab sync: back/forward, flow-step links and pasted deep links
  // all land on the right tab. The panel scrolls into view below the
  // sticky tab bar once React has shown it (the native anchor jump
  // cannot find a panel that was hidden when the hash changed).
  useEffect(() => {
    const onHash = () => {
      const next = tabIdFromHash(window.location.hash);
      if (!next) return;
      setActiveTab(next);
      requestAnimationFrame(() => {
        document.getElementById(next)?.scrollIntoView({ block: 'start' });
      });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Selecting a tab writes its hash — a history entry, so back/forward
  // works — and the hashchange listener above does the switching.
  const selectTab = useCallback((id: AppTabId) => {
    setActiveTab(id);
    const hash = APP_TABS.find((t) => t.id === id)?.hash ?? '#overview';
    if (window.location.hash !== hash) window.location.hash = hash;
  }, []);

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

          <AppTabs active={activeTab} onSelect={selectTab} />

          <section
            id="overview"
            className="rk-tabs__panel"
            role="tabpanel"
            aria-labelledby="tab-overview"
            tabIndex={0}
            hidden={activeTab !== 'overview'}
          >
            <FlowStepper steps={steps} />

            {!dismissed && (
              <div className="rk-starthere" data-testid="start-here">
                <p><strong>One minute for the check — no wallet needed.</strong>{' '}
                  Paste an address, read the key, rotate only if it is legacy, then record the fix.</p>
                <button type="button" className="rk-linklike" onClick={() => setDismissed(true)}>Dismiss</button>
              </div>
            )}
          </section>

          <section
            id="check-key"
            className="rk-tabs__panel"
            role="tabpanel"
            aria-labelledby="tab-check-key"
            tabIndex={0}
            hidden={activeTab !== 'check-key'}
          >
            <StatusCheck initialAddress={address ?? ''} onFlowState={onFlowState} />
            <p className="rk-tabs__next">
              {!flow.checked && (
                <a href="#rotate">Legacy key? See how to rotate →</a>
              )}
              {flow.checked && flow.registered === false && (
                <span>No key yet — your first send from QoreX registers a proven key automatically. No rotation needed.</span>
              )}
              {flow.checked && flow.registered === true && flow.proven === false && (
                <a href="#rotate">Legacy key? See how to rotate →</a>
              )}
              {flow.checked && flow.proven === true && (
                <span>Proven key — record the upgrade in the panel above.</span>
              )}
            </p>
          </section>

          <section
            id="rotate"
            className="rk-tabs__panel"
            role="tabpanel"
            aria-labelledby="tab-rotate"
            tabIndex={0}
            hidden={activeTab !== 'rotate'}
          >
            <h2 className="rk-h2">How to upgrade</h2>
            <UpgradePanel />
            <p className="rk-tabs__next">
              <a href="#proof">See the proof on chain →</a>
            </p>
          </section>

          <section
            id="proof"
            className="rk-tabs__panel"
            role="tabpanel"
            aria-labelledby="tab-proof"
            tabIndex={0}
            hidden={activeTab !== 'proof'}
          >
            <ProofBand />
          </section>

          <section
            id="questions"
            className="rk-tabs__panel"
            role="tabpanel"
            aria-labelledby="tab-questions"
            tabIndex={0}
            hidden={activeTab !== 'questions'}
          >
            <h2 className="rk-h2">{'Questions a\u00a0sceptic asks.'}</h2>
            <div className="rk-faq" aria-label="Questions">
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
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
