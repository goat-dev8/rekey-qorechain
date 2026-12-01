import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  CURRENT_KEY_FP, EXPLORER_ADDRESS, EXPLORER_TX, KEY_BYTES_LEN, LEGACY_BECH32,
  LEGACY_KEY_FP, PASS_BLOCK, PASS_TX, PQC_PRECOMPILE, PROVEN_KEY_FP,
  RECORD_BLOCK, RECORD_TX, REGISTRY_ADDRESS, REJECT_BLOCK, REJECT_TX,
  ROTATION_FEE, ROTATION_FEE_UQOR, ROTATION_GAS_LIMIT, ROTATION_GAS_USED,
  ROTATION_HEIGHT, ROTATION_TIME, ROTATION_TX, SAMPLE_BECH32, SAMPLE_CREATED_HEIGHT,
  SAMPLE_HEX, SIG_BYTES_LEN, SNAPSHOT_BLOCK, SNAPSHOT_CAPTURED_AT, SNAPSHOT_COUNT,
  STATUS_RUN_BLOCK,
} from '../config';
import { readBlockNumber, readUpgradeCount } from '../lib/chain';
import { fetchProxyHealth } from '../lib/proxyHealth';
import { Count, Rise, Tag, type TagKind } from '../components/bits';
import { ExpandingCta, Footer } from '../components/Closing';
import { DarkStage } from '../components/DarkStage';
import { HeroDiagram } from '../components/HeroDiagram';
import { Nav } from '../components/Nav';
import { Strip } from '../components/Strip';
import { Timeline } from '../components/Timeline';

const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

/**
 * Page order is the Rekey fingerprint — a cinematic rotation timeline, not
 * the usual hero + strip + sections:
 *  1. Opening: the G1 sentence alone, centred, with the live block line
 *  2. Timeline: one long vertical section, two scenes (old key shatters →
 *     new key is born on a full-bleed dark stage → proven)
 *  3. Proof wall: an irregular wall of records, no duplicates
 *  4. Checklist + paper receipt
 *  5. Closing: one line + the action
 * Every number comes from config.ts — no recorded number is handwritten in
 * a second place.
 */
export function LandingPage() {
  const blockQ = useQuery({ queryKey: ['block'], queryFn: readBlockNumber, staleTime: 15_000, retry: 1 });
  const countQ = useQuery({ queryKey: ['upgradeCount'], queryFn: readUpgradeCount, staleTime: 30_000, retry: 1 });
  // R-5: the proxy /health probe only runs once the proof wall (where its
  // result is displayed) is near the viewport. Firing it on mount meant
  // a quick landing → /app navigation aborted a probe nobody was looking
  // at yet — the ERR_ABORTED noise pass-2 QA saw on most loads. The
  // observer disconnects once fired; the probe itself (90s timeout, one
  // retry) lives in lib/proxyHealth.ts.
  const proofRef = useRef<HTMLElement>(null);
  const [proofInView, setProofInView] = useState(false);
  useEffect(() => {
    const el = proofRef.current;
    if (!el || proofInView) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setProofInView(true);
          obs.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [proofInView]);
  const proxyQ = useQuery({ queryKey: ['proxyHealth'], queryFn: () => fetchProxyHealth(), staleTime: 60_000, retry: 1, enabled: proofInView });
  const block = blockQ.data ?? null;

  return (
    <>
      <Nav />
      <main id="top">
        {/* 1 — Opening: the G1 sentence as the supporting title, then the
            interactive rotation diagram — the diagram is the hero's star,
            the title supports it. The top bar already carries the one
            action, so there is no CTA row here. */}
        <section className="rk-opening">
          <div className="rk-wrap">
            <Rise as="h1" plain className="rk-h1 rk-h1--sm" text="An app won't let me in with my old account." muted="I want to check the key, see the proof, and record the fix." />
            <HeroDiagram />
            <p className="rk-opening__live" data-testid="hero-live-line">
              {block !== null ? (
                <>Diana testnet · block {block.toLocaleString('en-US')} <Tag kind="LIVE" title="Block height read from evm-testnet on this visit" /></>
              ) : (
                <>Diana testnet · snapshot block {SNAPSHOT_BLOCK.toLocaleString('en-US')} <Tag kind="SNAPSHOT" title={`Recorded snapshot, captured ${SNAPSHOT_CAPTURED_AT}`} /></>
              )}
            </p>
            <p className="rk-opening__hint">Scroll — the rotation, in two scenes ↓</p>
          </div>
        </section>

        {/* 2 — The numbers strip: one narrow horizontal row, not cards. */}
        <Strip />

        {/* 3 — The timeline: two scenes. */}
        <Timeline />

        {/* 4 — The dark stage: the new key itself, byte by byte. */}
        <DarkStage />

        {/* 5 — Proof wall: an irregular wall of records, no duplicates. */}
        <section className="rk-proof" id="proof" ref={proofRef}>
          <div className="rk-wrap">
            <Rise as="h2" className="rk-h2" text="Every claim has a record." />
            <p className="rk-lead">Real hashes, real heights. Click any record to open it.</p>
            <div className="rk-proof__ctas">
              <Link to="/app" className="rk-btn rk-btn--primary"><span>Check an address</span><span className="rk-btn__arrow">→</span></Link>
            </div>
            <div className="rk-wall" data-testid="proof-wall">
              <WallBlock span={8} k="Rotation — the recorded one" tag={{ kind: 'RECORDED', title: 'Cosmos tx, verified against the chain' }}>
                <p className="rk-wall__hash rk-mono">{ROTATION_TX}</p>
                <p>height {ROTATION_HEIGHT.toLocaleString('en-US')} · code 0 · gas {ROTATION_GAS_USED.toLocaleString('en-US')} of {ROTATION_GAS_LIMIT.toLocaleString('en-US')} · fee {ROTATION_FEE} · {ROTATION_TIME} · signatures {SIG_BYTES_LEN.toLocaleString('en-US')} bytes each</p>
                <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">Open the rotation tx in the explorer →</a>
              </WallBlock>
              <WallBlock span={4} k="Registry counter" testid="registry-counter" tag={countQ.isPending ? undefined : countQ.data != null ? { kind: 'LIVE', title: 'Read from RekeyRegistry on chain' } : { kind: 'SNAPSHOT', title: `Recorded snapshot, captured ${SNAPSHOT_CAPTURED_AT}` }}>
                {countQ.isPending ? (
                  <>
                    <p className="rk-wall__big">Reading…</p>
                    <p>accounts upgraded</p>
                    <p className="rk-wall__sub">Reading the counter from RekeyRegistry — no number is claimed until it answers.</p>
                  </>
                ) : countQ.data !== null && countQ.data !== undefined ? (
                  <>
                    <p className="rk-wall__big"><Count to={countQ.data} /></p>
                    <p>account{countQ.data === 1 ? '' : 's'} upgraded</p>
                    <p className="rk-wall__sub">RekeyRegistry {short(REGISTRY_ADDRESS)}</p>
                  </>
                ) : (
                  <>
                    <p className="rk-wall__big"><Count to={SNAPSHOT_COUNT} /></p>
                    <p>account{SNAPSHOT_COUNT === 1 ? '' : 's'} upgraded</p>
                    <p className="rk-wall__sub">Live read failed on this visit — snapshot value, labelled.</p>
                  </>
                )}
              </WallBlock>
              <WallBlock span={4} k="Registry record — the first upgrade" tag={{ kind: 'RECORDED', title: 'The transition, on chain' }}>
                <p className="rk-wall__hash rk-mono">{short(RECORD_TX)}</p>
                <p>counter went 0 → 1 · block {RECORD_BLOCK.toLocaleString('en-US')}</p>
                <a href={`${EXPLORER_TX}${RECORD_TX}`} target="_blank" rel="noreferrer">Open the record tx →</a>
              </WallBlock>
              <WallBlock span={4} k="PopGate refuses the legacy key" tag={{ kind: 'RECORDED', title: 'Reverted on chain' }}>
                <p className="rk-wall__hash rk-mono">{short(REJECT_TX)}</p>
                <p>reverted · block {REJECT_BLOCK.toLocaleString('en-US')}</p>
                <a href={`${EXPLORER_TX}${REJECT_TX}`} target="_blank" rel="noreferrer">Open the reject tx →</a>
              </WallBlock>
              <WallBlock span={4} k="PopGate accepts the rotated key" tag={{ kind: 'RECORDED', title: 'Passed on chain' }}>
                <p className="rk-wall__hash rk-mono">{short(PASS_TX)}</p>
                <p>passed · block {PASS_BLOCK.toLocaleString('en-US')}</p>
                <a href={`${EXPLORER_TX}${PASS_TX}`} target="_blank" rel="noreferrer">Open the pass tx →</a>
              </WallBlock>
              <WallBlock span={7} dark k="The account today — rotated a second time" tag={{ kind: 'RECORDED', title: 'A live `rekey status` run after a second rotation, 2026-11-29' }} testid="terminal-log">
                <pre className="rk-wall__pre">{TERMINAL_VERBATIM}</pre>
                <p className="rk-wall__note">Second rotation — 2026-11-29, block {STATUS_RUN_BLOCK.toLocaleString('en-US')}. The account was rotated again after the recorded rotation, so the key on chain now (sha256…{CURRENT_KEY_FP.slice(0, 8)}…) is newer than the rotation&rsquo;s key (sha256…{PROVEN_KEY_FP.slice(0, 8)}…).</p>
              </WallBlock>
              <WallBlock span={5} k="REST proxy" testid="proxy-status" tag={proxyQ.data === true ? { kind: 'LIVE', title: 'GET /health on the proxy, this visit' } : proxyQ.data === false ? { kind: 'LIVE', title: 'Checked on this visit' } : undefined}>
                {proxyQ.isPending ? (
                  <>
                    <p className="rk-wall__big">Checking…</p>
                    <p>REST proxy status</p>
                    <p className="rk-wall__sub">Probing /health — no status is claimed until it answers.</p>
                  </>
                ) : proxyQ.data === true ? (
                  <>
                    <p className="rk-wall__big">Live</p>
                    <p>REST proxy answers /health</p>
                    <p className="rk-wall__sub">rekey-rest-proxy · ok:true</p>
                  </>
                ) : proxyQ.data === false ? (
                  <>
                    <p className="rk-wall__big">Down</p>
                    <p>REST proxy /health did not answer ok</p>
                    <p className="rk-wall__sub">REST reads fall back to the snapshot.</p>
                  </>
                ) : (
                  <>
                    <p className="rk-wall__big">—</p>
                    <p>REST proxy status unavailable</p>
                    <p className="rk-wall__sub">Could not be read on this visit — no status is claimed.</p>
                  </>
                )}
              </WallBlock>
              <WallBlock span={8} dark k="What the chain actually returns" tag={{ kind: 'RECORDED', title: 'The sample account’s actual pqcKeyStatus return' }}>
                <svg viewBox="0 0 560 220" className="rk-diagram" role="img" aria-label="Diagram: address goes into pqcKeyStatus, four values come out, possessionProven decides the gate">
                  <motion.path d="M40 110 H150 M410 110 H520" stroke="var(--rk-brass)" strokeWidth="2" fill="none"
                    initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 0.9, ease: [0.65, 0, 0.35, 1] }} />
                  <rect x="150" y="55" width="260" height="110" rx="10" fill="none" stroke="var(--rk-ground)" strokeOpacity="0.35" />
                  <text x="170" y="90" fill="var(--rk-ground)" fontSize="15" fontFamily="monospace">pqcKeyStatus({short(SAMPLE_HEX)})</text>
                  <text x="170" y="118" fill="var(--rk-ground)" fontSize="13" fontFamily="monospace" opacity="0.7">{short(PQC_PRECOMPILE)} · evm-testnet</text>
                  <text x="40" y="40" fill="var(--rk-ground)" fontSize="13" opacity="0.7">input · address</text>
                  <text x="520" y="40" textAnchor="end" fill="var(--rk-ground)" fontSize="13" opacity="0.7">output · gate decision</text>
                </svg>
                <p className="rk-wall__sub">returns → (true, 1, {KEY_BYTES_LEN.toLocaleString('en-US')} bytes, true) — possessionProven decides the gate</p>
              </WallBlock>
              <WallBlock span={4} k="Sample account" tag={{ kind: 'RECORDED', title: 'The account the rotation belongs to' }}>
                <p className="rk-wall__hash rk-mono" title={SAMPLE_BECH32}>{short(SAMPLE_BECH32)}</p>
                <p className="rk-mono">{SAMPLE_HEX}</p>
                <a href={`${EXPLORER_ADDRESS}${SAMPLE_HEX}`} target="_blank" rel="noreferrer">Open the account in the explorer →</a>
              </WallBlock>
            </div>
            <p className="rk-note">
              Key hashes are keccak256 of the exact {KEY_BYTES_LEN.toLocaleString('en-US')}-byte keys in the rotation transaction. The legacy
              sample is <span className="rk-mono">{LEGACY_BECH32}</span> — never rotated.
            </p>
          </div>
        </section>

        {/* 4 — Checklist + paper receipt */}
        <section className="rk-verify" id="verify">
          <div className="rk-wrap rk-verify__grid">
            <div>
              <Rise as="h2" className="rk-h2" text="The upgrade, in five steps." />
              <ul className="rk-verify__list">
                {[
                  'Check the address — read pqcKeyStatus. Four values; possessionProven decides.',
                  'Make the new key — ML-DSA-87, generated locally in QoreX or the CLI. It never leaves your device.',
                  'Rotate — MsgRotatePQCKey, dual-signed: the old key signs and the new key signs; the transaction itself is hybrid-signed by the old key.',
                  'Record — sign the record text in QoreX; the registry checks the signature on chain and the counter goes up by one. You pay nothing.',
                  'Re-check and retire — possessionProven reads true, the gate accepts, the old key no longer opens anything. Rotation closes any EVM window and deletes 7702 consent.',
                ].map((t, i) => (
                  <li key={t}><span className="rk-verify__n" aria-hidden>{i + 1}</span> <span>{t}</span></li>
                ))}
              </ul>
            </div>
            <div className="rk-receipt" data-testid="cli-receipt">
              <p className="rk-receipt__head"><span>Rotation receipt</span> <Tag kind="RECORDED" title="Commands and outputs from the recorded rotation" /></p>
              <pre>{RECEIPT}</pre>
              <p className="rk-receipt__foot">This receipt prints no secret. The new key file was written mode 0600 before broadcast.</p>
            </div>
          </div>
        </section>

        {/* 5 — Closing: one line + the action */}
        <ExpandingCta />
      </main>
      <Footer />
    </>
  );
}

function WallBlock({ span, dark, k, tag, children, testid }: {
  span: 4 | 5 | 7 | 8; dark?: boolean; k: string;
  tag?: { kind: TagKind; title: string }; children: React.ReactNode; testid?: string;
}) {
  return (
    <div className={`rk-wall__block rk-wall__span-${span} ${dark ? 'is-dark' : ''}`} data-testid={testid}>
      <p className="rk-wall__k"><span className="rk-wall__title">{k}</span> {tag && <span className="rk-wall__chip"><Tag kind={tag.kind} title={tag.title} /></span>}</p>
      {children}
    </div>
  );
}

/** The receipt: the exact `rekey upgrade` print lines (cli/src/cli.ts) for
 *  the recorded rotation, with the real values. */
const RECEIPT = `$ rekey upgrade ${SAMPLE_BECH32} --old-key ./old-key.json --new-key-out ./new-key.json --execute --confirm ROTATE
New key written to ./new-key.json (mode 0600).
Old key fingerprint: sha256…${LEGACY_KEY_FP}
New key fingerprint: sha256…${PROVEN_KEY_FP}
Fee: ${ROTATION_FEE_UQOR} uqor, gas limit: ${ROTATION_GAS_LIMIT}
Rotation broadcast. Tx hash: ${ROTATION_TX}
Explorer: ${EXPLORER_TX}${ROTATION_TX}
Re-run \`rekey status\` to confirm possession_proven=true.`;

/** Verbatim output of a live `rekey status` run on the sample account
 *  (node cli/dist/cli.js status, 2026-11-29, block 10943231). */
const TERMINAL_VERBATIM = `Rekey status — ${SAMPLE_BECH32}
  EVM address: ${SAMPLE_HEX}

Post-quantum key status (precompile pqcKeyStatus):
  registered:        true
  algorithm_id:      1 (1 = ML-DSA-87)
  pubkey:            ${KEY_BYTES_LEN} bytes (sha256…${CURRENT_KEY_FP})
  possession_proven: true
  source: EVM eth_call ${PQC_PRECOMPILE} @ https://evm-testnet.qore.host
  block height (EVM): ${STATUS_RUN_BLOCK}

Post-quantum key status (REST):
  found:               true
  possession_proven:   true
  algorithm_id:        1 (dilithium5)
  key_type:            hybrid
  classical_key_source: stored
  created_at_height:   ${SAMPLE_CREATED_HEIGHT}
  migration_public_key: none
  source: REST GET https://api-testnet.qore.host/qorechain/pqc/v1/account/{address}
  block height (Cosmos): ${STATUS_RUN_BLOCK}

Standing permissions the rotation will touch:
  authz grants:        0 grant(s)
  source: REST GET https://api-testnet.qore.host/cosmos/authz/v1beta1/grants/granter/{address} (height ${STATUS_RUN_BLOCK})
  EVM window:          none
  source: REST GET https://api-testnet.qore.host/qorechain/pqc/v1/evm_window/{address} (height ${STATUS_RUN_BLOCK})
  EIP-7702 consent:    none
  source: REST GET https://api-testnet.qore.host/qorechain/pqc/v1/evm_delegation_consent/{address} (height ${STATUS_RUN_BLOCK})

Verdict: PROVEN — key is registered with proof of possession. No upgrade needed.`;
