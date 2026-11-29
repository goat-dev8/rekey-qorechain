import { useQuery } from '@tanstack/react-query';
import { motion, useScroll } from 'framer-motion';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { EXPLORER_TX, ROTATION_TX, SAMPLE_HEX } from '../config';
import { KEY_BYTES } from '../data/provenKey';
import snapshot from '../data/snapshot.json';
import { readBlockNumber, readUpgradeCount } from '../lib/chain';
import { Count, Rise, SvgCheck, Tag } from '../components/bits';
import { ByteField } from '../components/ByteField';
import { ExpandingCta, Footer } from '../components/Closing';
import { Lattice } from '../components/Lattice';
import { Nav } from '../components/Nav';
import { Shatter } from '../components/Shatter';
import { Story } from '../components/Story';
import { StatusCheck } from '../components/StatusCheck';

const SNAP = snapshot as unknown as {
  capturedAt: string;
  sample: { legacy: number; total: number };
  rotation: { txHash: string; gasUsed: number; fee: string; height: number; time: string };
  registry: { deployed: boolean };
};

const PROVEN_HASH = '0x5f91ee567b07492abc34b325506abb8c867d21ab43cb25bc96c96fac01aba8b7';
const LEGACY_HASH = '0x461f317375370dd41bc7cd06f8a9aacdabde6fa551f2ee2b92c78d83a827adcb';

export function LandingPage() {
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const blockQ = useQuery({ queryKey: ['block'], queryFn: readBlockNumber, staleTime: 15_000, retry: 1 });
  const countQ = useQuery({ queryKey: ['upgradeCount'], queryFn: readUpgradeCount, staleTime: 30_000, retry: 1 });
  const block = blockQ.data ?? null;

  return (
    <>
      <Nav />
      <main id="top">
        {/* 1 — Artefact hero */}
        <section ref={heroRef} className="rk-hero">
          <Lattice variant="paper" />
          <div className="rk-wrap rk-hero__grid">
            <div className="rk-hero__copy">
              <Rise as="h1" className="rk-h1" text="Turn the key." muted="Prove it." />
              <p className="rk-lead">
                An app won&rsquo;t let me in with my old account. I want one tap
                that fixes it so I can get in.
              </p>
              <div className="rk-hero__ctas">
                <Link to="/app" className="rk-btn rk-btn--primary"><span>Check an address</span><span className="rk-btn__arrow">→</span></Link>
                <a href="#proof" className="rk-btn rk-btn--ghost"><span>See the proof</span></a>
              </div>
              <p className="rk-hero__live" data-testid="hero-live-line">
                {block !== null ? (
                  <><Tag kind="LIVE" title="Block height read from evm-testnet on this visit" /> Diana testnet · block {block.toLocaleString('en-US')}</>
                ) : (
                  <><Tag kind="SNAPSHOT" title={`Recorded snapshot, captured ${SNAP.capturedAt}`} /> Diana testnet · snapshot block 10,941,336</>
                )}
              </p>
            </div>
            <div className="rk-hero__art">
              <ByteField bytes={KEY_BYTES} scatter={scrollYProgress} label="The proven key — 2,592 real bytes from rotation tx 322794CE… Hover a cell to inspect it." />
              <p className="rk-hero__art-tag"><Tag kind="RECORDED" title="Taken verbatim from the rotation transaction" /> 2,592-byte ML-DSA-87 public key</p>
            </div>
          </div>
        </section>

        {/* 2 — Live big-number strip */}
        <section className="rk-strip" aria-label="Key numbers">
          <div className="rk-wrap rk-strip__grid">
            <div>
              <p className="rk-strip__num" data-testid="strip-legacy"><Count to={SNAP.sample.legacy} /><span> of </span><Count to={SNAP.sample.total} /></p>
              <p>recent signers held a legacy key <Tag kind="RECORDED" title="Live sample of recent signers, 2026-11-28" /></p>
            </div>
            <div>
              <p className="rk-strip__num"><Count to={2592} /></p>
              <p>bytes in one ML-DSA-87 public key <Tag kind="RECORDED" title="Measured from the rotation transaction" /></p>
            </div>
            <div>
              <p className="rk-strip__num"><Count to={SNAP.rotation.gasUsed} /></p>
              <p>gas for the rotation, fee {SNAP.rotation.fee} <Tag kind="RECORDED" title="Rotation tx 322794CE, 2026-11-29" /></p>
            </div>
            <div>
              <p className="rk-strip__num" data-testid="registry-counter">
                {countQ.data !== null && countQ.data !== undefined ? <Count to={countQ.data} /> : '—'}
              </p>
              <p>
                accounts upgraded {countQ.data !== null && countQ.data !== undefined
                  ? <Tag kind="LIVE" title="Read from RekeyRegistry on chain" />
                  : <Tag kind="ILLUSTRATION" title="RekeyRegistry is not deployed yet — no number is shown until the counter is read from chain" />}
              </p>
            </div>
          </div>
          <p className="rk-wrap rk-note">
            The 17-of-190 sample was walked newest-first through REST on 2026-11-28.
            Including the team&rsquo;s own test account it is 18 of 192. The registry
            counter is a chain read, never a typed number.
          </p>
        </section>

        {/* 3 — Pinned scroll story */}
        <Story
          steps={[
            ['Paste an address', 'The app reads pqcKeyStatus from evm-testnet. Four values come back: registered, algorithm, public key, possessionProven.'],
            ['See false', 'A legacy key shows possessionProven: false. PoP-gated apps refuse the account — re-registering the same key is refused too.'],
            ['Upgrade in QoreX or the CLI', 'Rotation is dual-signed by the old and new keys and runs in QoreX\u2019s own key screen or the local companion CLI. This page never sees a secret.'],
            ['Refresh: true', 'The same address now reads possessionProven: true, the gate accepts it, and the registry counter goes up by one.'],
          ]}
          preview={(step) => (
            <div className="rk-story__card">
              {step === 0 && <MiniStatus label="Paste an address" body="0x2e46…97cb — or any 0x / qor1… address." />}
              {step === 1 && <MiniStatus label="possessionProven" body="false — the gate refuses this account." bad />}
              {step === 2 && <MiniStatus label="Rotate (QoreX / CLI)" body="Dual-signed MsgRotatePQCKey. Old key signs, new key signs. Nothing leaves your device." />}
              {step === 3 && <MiniStatus label="possessionProven" body="true — the gate accepts. Same address." good />}
            </div>
          )}
        />

        {/* 4 — Threat shatter */}
        <Shatter />

        {/* 5 — Dark contrast stage: live diagram + terminal log */}
        <section className="rk-stage" data-dark id="stage">
          <div className="rk-wrap rk-stage__grid">
            <div>
              <Rise as="h2" className="rk-h2 rk-h2--light" text="What the chain actually returns." />
              <p className="rk-stage__lead">
                One call, <code>pqcKeyStatus</code>, on the precompile. Four values.
                The fourth one decides whether the account gets in.
              </p>
              <svg viewBox="0 0 560 220" className="rk-diagram" role="img" aria-label="Diagram: address goes into pqcKeyStatus, four values come out, possessionProven decides the gate">
                <motion.path d="M40 110 H150 M410 110 H520" stroke="#B7791F" strokeWidth="2" fill="none"
                  initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 0.9, ease: [0.65, 0, 0.35, 1] }} />
                <rect x="150" y="55" width="260" height="110" rx="10" fill="none" stroke="#F5F1E6" strokeOpacity="0.35" />
                <text x="170" y="90" fill="#F5F1E6" fontSize="15" fontFamily="monospace">pqcKeyStatus(0x2e46…97cb)</text>
                <text x="170" y="118" fill="#F5F1E6" fontSize="13" fontFamily="monospace" opacity="0.7">0x…0a02 · evm-testnet</text>
                <text x="170" y="145" fill="#B7791F" fontSize="13" fontFamily="monospace">→ (true, 1, 2,592 bytes, true)</text>
                <text x="40" y="40" fill="#F5F1E6" fontSize="13" opacity="0.7">address in</text>
                <text x="410" y="40" fill="#F5F1E6" fontSize="13" opacity="0.7">gate decides</text>
              </svg>
            </div>
            <div className="rk-terminal" data-testid="terminal-log">
              <p className="rk-terminal__head">Terminal — real events <Tag kind="RECORDED" /></p>
              <pre>{`$ rekey status qor1flgnfr632m45n02ag5ghv5chvalr09wvtwjvxu
registered:        true
algorithmId:       1 (ML-DSA-87)
pubkey length:     2592 bytes
possessionProven:  true

$ rotation tx 322794CE…52492D
height 10940416 · code 0 · gas 437189 · fee 0.06 QOR
2026-11-29T00:50:13Z`}</pre>
              <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">Open the rotation tx in the explorer →</a>
            </div>
          </div>
        </section>

        {/* 6 — Proof wall dual marquee */}
        <section className="rk-proof" id="proof">
          <div className="rk-wrap">
            <Rise as="h2" className="rk-h2" text="Every claim has a record." />
            <p className="rk-lead">Real hashes, real heights. Click any record to open it.</p>
          </div>
          <div className="rk-marquee" aria-label="Recorded proofs">
            <div className="rk-marquee__track">
              {[...PROOF_ITEMS, ...PROOF_ITEMS].map((it, i) => (
                <a key={i} className="rk-marquee__item" href={it.href} target="_blank" rel="noreferrer">
                  <span className="rk-marquee__k">{it.k}</span>
                  <span className="rk-mono">{it.v}</span>
                </a>
              ))}
            </div>
          </div>
          <div className="rk-marquee rk-marquee--rev" aria-hidden>
            <div className="rk-marquee__track">
              {[...PROOF_ITEMS_2, ...PROOF_ITEMS_2].map((it, i) => (
                <span key={i} className="rk-marquee__item">
                  <span className="rk-marquee__k">{it.k}</span>
                  <span className="rk-mono">{it.v}</span>
                </span>
              ))}
            </div>
          </div>
          <p className="rk-wrap rk-note">
            <Tag kind="RECORDED" title="All items above are verbatim chain records" /> Key hashes are
            keccak256 of the exact 2,592-byte keys in the rotation transaction.
          </p>
        </section>

        {/* 7 — Checklist + CLI receipt */}
        <section className="rk-verify" id="verify">
          <div className="rk-wrap rk-verify__grid">
            <div>
              <Rise as="h2" className="rk-h2" text="Verify it yourself." />
              <ul className="rk-verify__list">
                {[
                  'Read pqcKeyStatus for the sample address — four values, possessionProven true.',
                  'Open the rotation tx in the explorer — code 0, height 10940416.',
                  'Hash the proven key — keccak256 matches 0x5f91ee56…ba8b7.',
                  'Run the companion CLI status command — same four values, no secret needed.',
                ].map((t) => (
                  <li key={t}><SvgCheck on /> <span>{t}</span></li>
                ))}
              </ul>
            </div>
            <div className="rk-receipt" data-testid="cli-receipt">
              <p className="rk-receipt__head">CLI receipt <Tag kind="RECORDED" title="Commands and outputs from the recorded rotation" /></p>
              <pre>{`$ rekey status 0x4fd1348f5156eb49bd5d4511765317677e3795cc
registered: true · algorithmId: 1
pubkey: 2592 bytes · possessionProven: true

$ rekey upgrade --old-key ./old-key.json
new key written (0600) before broadcast
tx 322794CE83E9F42CEFD0D1C5E813B0D841FB18B7
    DA7B88996B2B68CFDA52492D · code 0`}</pre>
              <p className="rk-note">The CLI never prints a secret and never reads a mnemonic from argv.</p>
            </div>
          </div>
        </section>

        {/* App preview strip */}
        <section className="rk-appstrip" id="app-preview">
          <div className="rk-wrap">
            <Rise as="h2" className="rk-h2" text="Check an address. See the proof." />
            <StatusCheck initialAddress={SAMPLE_HEX} compact />
            <p className="rk-note"><Link to="/app">Open the full app →</Link> for grants, EVM window, 7702 consent and the upgrade panel.</p>
          </div>
        </section>

        <ExpandingCta />
      </main>
      <Footer />
    </>
  );
}

function MiniStatus({ label, body, bad, good }: { label: string; body: string; bad?: boolean; good?: boolean }) {
  return (
    <div className={`rk-mini ${bad ? 'is-bad' : ''} ${good ? 'is-good' : ''}`}>
      <p className="rk-mini__label">{label}</p>
      <p className="rk-mini__body">{body}</p>
    </div>
  );
}

const PROOF_ITEMS = [
  { k: 'rotation tx', v: '322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D', href: `${EXPLORER_TX}${ROTATION_TX}` },
  { k: 'proven key hash', v: PROVEN_HASH, href: `${EXPLORER_TX}${ROTATION_TX}` },
  { k: 'legacy key hash', v: LEGACY_HASH, href: `${EXPLORER_TX}${ROTATION_TX}` },
  { k: 'sample account', v: SAMPLE_HEX, href: `${EXPLORER_TX}${ROTATION_TX}` },
];

const PROOF_ITEMS_2 = [
  { k: 'rotation height', v: '10940416' },
  { k: 'rotation gas', v: '437189' },
  { k: 'rotation fee', v: '0.06 QOR' },
  { k: 'key created height', v: '10940395' },
  { k: 'precompile', v: '0x0000000000000000000000000000000000000a02' },
  { k: 'rotation time', v: '2026-11-29T00:50:13Z' },
];
