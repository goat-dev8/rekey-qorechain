import { motion, useScroll, useTransform, type MotionValue } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import {
  EXPLORER_ADDRESS, EXPLORER_TX, KEY_BYTES_LEN, LEGACY_BECH32, LEGACY_KEY_FP,
  LEGACY_KEY_KECCAK, PASS_BLOCK, PASS_TX, PROVEN_KEY_FP,
  REGISTRY_ADDRESS, ROTATION_HEIGHT, ROTATION_TX, SAMPLE_BECH32, SAMPLE_HEX,
  SAMPLE_LEGACY, SAMPLE_TOTAL,
} from '../config';
import { KEY_BYTES as LEGACY_KEY } from '../data/legacyKey';
import { KEY_BYTES } from '../data/provenKey';
import { readUpgradeCount } from '../lib/chain';
import { Count, Rise, Tag } from './bits';
import { ByteField } from './ByteField';
import { KeyTurn } from './KeyTurn';

const short = (h: string) => `${h.slice(0, 10)}…${h.slice(-6)}`;

/**
 * The rotation, as a vertical timeline — one long section, three scenes,
 * each a different composition and a different motion:
 *  01 The old key shatters (dark panel; its cells scatter with scroll)
 *  02 The new key is born (full-bleed dark stage; the brass key draws and
 *     turns once, the 2,592 real bytes reveal row by row with scroll)
 *  03 Proven (centred verdict; the live registry counter counts up)
 * A brass spine runs down the left with a numbered node per scene. All
 * motion is transform/opacity only (the key's stroke-dash draw is the one
 * sanctioned exception: drawing a key is the motion).
 */
export function Timeline() {
  const countQ = useQuery({ queryKey: ['upgradeCount'], queryFn: readUpgradeCount, staleTime: 30_000, retry: 1 });
  const count = countQ.data ?? null;
  const stageRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: stageProgress } = useScroll({ target: stageRef, offset: ['start end', 'end start'] });
  const reveal = useTransform(stageProgress, [0.15, 0.85], [0.25, 1]);

  return (
    <section className="rk-timeline" id="story">
      <div className="rk-timeline__spine" aria-hidden />
      <div className="rk-wrap">
        <Rise as="h2" className="rk-h2" text="The rotation, in three scenes." />
        <p className="rk-lead">
          One address. One old key that never proved possession. One rotation.
          Three scenes — the old key shatters, the new key is born, the
          account is proven.
        </p>

        {/* 01 — The old key shatters. */}
        <div className="rk-scene">
          <p className="rk-scene__n" aria-hidden>01</p>
          <h3>The old key shatters.</h3>
          <p className="rk-scene__lede">
            The account was registered, but the key never proved possession.
            PoP-gated apps refuse it — and re-registering the same key is
            refused too. Scroll: the old key&rsquo;s bytes disperse.
          </p>
          <OldKeyPanel />
          <p className="rk-scene__stat" data-testid="scene1-sample">
            <Count to={SAMPLE_LEGACY} /> of <Count to={SAMPLE_TOTAL} /> recent signers held a
            legacy key <Tag kind="RECORDED" title="Live sample of recent signers, 2026-11-28" /> —{' '}
            including the team&rsquo;s own test account it is 18 of 192.
          </p>
        </div>
      </div>

      {/* 02 — The new key is born. Full-bleed dark stage. */}
      <div className="rk-darkstage" ref={stageRef}>
        <div className="rk-wrap">
          <div className="rk-scene rk-scene--dark">
            <p className="rk-scene__n" aria-hidden>02</p>
            <h3>The new key is born.</h3>
            <p className="rk-scene__lede">
              Rotation is dual-signed by the old and new keys. The new key is
              a {KEY_BYTES_LEN}-byte ML-DSA-87 key — its bytes are the field
              below, alive. Hover a cell to inspect it.
            </p>
            <div className="rk-darkstage__key">
              <KeyTurn />
            </div>
            <div className="rk-darkstage__field" data-testid="dark-stage">
              <ByteField bytes={KEY_BYTES} dark reveal={reveal} label="The proven key — 2,592 bytes, ML-DSA-87. Hover a cell to inspect it." />
            </div>
            <p className="rk-darkstage__facts">
              {KEY_BYTES_LEN.toLocaleString('en-US')} bytes · ML-DSA-87 · sha256…{PROVEN_KEY_FP} ·{' '}
              installed by rotation{' '}
              <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">{ROTATION_TX.slice(0, 8)}…{ROTATION_TX.slice(-6)}</a>{' '}
              (height {ROTATION_HEIGHT.toLocaleString('en-US')})
            </p>
          </div>
        </div>
      </div>

      <div className="rk-wrap">
        {/* 03 — Proven. */}
        <div className="rk-scene rk-scene--verdict">
          <p className="rk-scene__n" aria-hidden>03</p>
          <h3>Proven.</h3>
          <p className="rk-scene__lede">
            The same address, the same account — now the gate accepts it. One
            rotation, and a half-protected account is fully protected.
          </p>
          <RotationGlyph />
          <p className="rk-scene__big" data-testid="scene3-counter">
            {count !== null ? <><Count to={count} /> <span>account{count === 1 ? '' : 's'} upgraded</span></> : '—'}
          </p>
          <p className="rk-scene__sub">
            {count !== null ? (
              <><Tag kind="LIVE" title="Read from RekeyRegistry on chain" /> RekeyRegistry {short(REGISTRY_ADDRESS)}</>
            ) : (
              'The counter could not be read on this visit — no number is claimed.'
            )}
          </p>
          <p className="rk-scene__verdict">
            PopGate accepts the rotated key —{' '}
            <a href={`${EXPLORER_TX}${PASS_TX}`} target="_blank" rel="noreferrer">pass tx {short(PASS_TX)}</a>{' '}
            (block {PASS_BLOCK.toLocaleString('en-US')}). Same address:{' '}
            <a href={`${EXPLORER_ADDRESS}${SAMPLE_HEX}`} target="_blank" rel="noreferrer">{SAMPLE_BECH32}</a>.
          </p>
        </div>
      </div>
    </section>
  );
}

/** The old key's panel: its bytes disperse with scroll (transform/opacity
 *  only), the gate values stay readable at rest — so the panel is populated
 *  before any scrolling, not just while moving. */
function OldKeyPanel() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const scatter = useTransform(scrollYProgress, [0.25, 0.75], [0, 1]);
  return (
    <div ref={ref} className="rk-shatter__panel is-brittle">
      <div className="rk-shatter__head">
        <h4>Before — the old key</h4>
        <Tag kind="RECORDED" title="Taken verbatim from the rotation transaction" />
      </div>
      <div className="rk-shatter__field" aria-hidden>
        {Array.from({ length: 24 * 18 }, (_, k) => LEGACY_KEY[(k * 6) % LEGACY_KEY.length]).map((v, i) => (
          <BrittleCell key={i} v={v} i={i} scatter={scatter} />
        ))}
      </div>
      <dl className="rk-shatter__facts">
        <div><dt>registered</dt><dd>true</dd></div>
        <div><dt>algorithmId</dt><dd>1 · ML-DSA-87</dd></div>
        <div><dt>possessionProven</dt><dd>false</dd></div>
        <div><dt>key keccak</dt><dd className="rk-mono">{LEGACY_KEY_KECCAK.slice(0, 10)}…{LEGACY_KEY_KECCAK.slice(-6)}</dd></div>
      </dl>
      <p className="rk-shatter__verdict">possessionProven: false — gates refuse it.</p>
      <p className="rk-note">
        The legacy sample is <span className="rk-mono">{LEGACY_BECH32}</span> — never rotated.
        Bytes from rotation tx{' '}
        <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">{ROTATION_TX.slice(0, 8)}…{ROTATION_TX.slice(-6)}</a> · testnet, 2026-11-29.
      </p>
    </div>
  );
}

function BrittleCell({ v, i, scatter }: { v: number; i: number; scatter: MotionValue<number> }) {
  const cx = (i % 24) - 11.5;
  const cy = Math.floor(i / 24) - 8.5;
  const STEP = 11;
  const restX = cx * STEP;
  const restY = cy * STEP;
  const ang = Math.atan2(cy, cx);
  const dist = Math.hypot(cx, cy);
  const x = useTransform(scatter, (s) => restX + Math.cos(ang) * s * dist * 9);
  const y = useTransform(scatter, (s) => restY + Math.sin(ang) * s * dist * 9 + s * 26);
  const opacity = useTransform(scatter, (s) => 1 - s * 0.85);
  const rotate = useTransform(scatter, (s) => s * (i % 2 === 0 ? 140 : -140));
  const alpha = (0.25 + (v / 255) * 0.6).toFixed(2);
  return (
    <motion.span
      className="rk-shatter__cell"
      style={{ x, y, opacity, rotate, backgroundColor: `rgba(245,241,230,${alpha})` }}
    />
  );
}

/** The rotation, as one glyph: the old key (grey, dashed — never proven)
 *  turns into the new key (brass, solid — proven) along a circular arrow.
 *  Both keys are drawn from the rotation's real key hashes. */
function RotationGlyph() {
  return (
    <svg viewBox="0 0 560 150" className="rk-glyph" role="img"
      aria-label="Rotation glyph: the old key, possessionProven false, turns into the new key, possessionProven true, by rotation 322794CE">
      <g transform="translate(90 55)">
        <circle r="22" fill="none" stroke="#4A463D" strokeWidth="2" strokeDasharray="5 4" />
        <line x1="0" y1="22" x2="0" y2="58" stroke="#4A463D" strokeWidth="2" strokeDasharray="5 4" />
        <line x1="0" y1="34" x2="14" y2="34" stroke="#4A463D" strokeWidth="2" strokeDasharray="5 4" />
        <line x1="0" y1="46" x2="10" y2="46" stroke="#4A463D" strokeWidth="2" strokeDasharray="5 4" />
      </g>
      <text x="90" y="132" textAnchor="middle" fontSize="12" fontFamily="monospace" fill="#4A463D">old key · false</text>
      <path d="M170 55 C 220 10, 340 10, 390 55" fill="none" stroke="#B7791F" strokeWidth="2.5" />
      <path d="M390 55 l-12 -8 M390 55 l-2 14" fill="none" stroke="#B7791F" strokeWidth="2.5" strokeLinecap="round" />
      <text x="280" y="26" textAnchor="middle" fontSize="12" fontFamily="monospace" fill="#B7791F">one rotation</text>
      <g transform="translate(470 55)">
        <circle r="22" fill="none" stroke="#B7791F" strokeWidth="3" />
        <circle r="12" fill="none" stroke="#B7791F" strokeWidth="1.5" opacity="0.55" />
        <line x1="0" y1="22" x2="0" y2="58" stroke="#B7791F" strokeWidth="3" strokeLinecap="round" />
        <line x1="0" y1="34" x2="16" y2="34" stroke="#B7791F" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="0" y1="46" x2="12" y2="46" stroke="#B7791F" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <text x="470" y="132" textAnchor="middle" fontSize="12" fontFamily="monospace" fill="#161513">new key · true</text>
      <text x="280" y="150" textAnchor="middle" fontSize="11" fontFamily="monospace" fill="#4A463D">sha256…{LEGACY_KEY_FP} → sha256…{PROVEN_KEY_FP}</text>
    </svg>
  );
}
