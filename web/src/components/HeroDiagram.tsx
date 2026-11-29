import { motion, useReducedMotion } from 'framer-motion';
import {
  EXPLORER_TX, LEGACY_KEY_FP, PROVEN_KEY_FP, ROTATION_HEIGHT, ROTATION_TX,
} from '../config';
import { KEY_BYTES as LEGACY_KEY } from '../data/legacyKey';
import { KEY_BYTES as PROVEN_KEY } from '../data/provenKey';

/**
 * The hero diagram — the rotation in one glance, and the hero's visual.
 * Old key (drawn from the real legacy key bytes) shatters; one rotation
 * (the recorded tx) turns it into the new key (drawn from the real proven
 * key bytes), proven. Every element is real data: the teeth lengths come
 * from the keys themselves, the states are the accounts' actual
 * possessionProven values, the tx is the recorded rotation. No stock, no
 * decoration for its own sake. All motion is transform/opacity only
 * (stroke-dash draw + scatter + stamp); reduced motion renders the final
 * state with no animation. This is a different composition from the
 * timeline's vertical scenes and the dark stage's vertical turning key:
 * here the keys lie flat, side by side, and the story reads left to right.
 */
const TEETH_X = [120, 155, 190, 225, 260, 290];

function teeth(bytes: Uint8Array) {
  return TEETH_X.map((_, i) => 12 + (bytes[(i * 371) % bytes.length] % 28));
}

export function HeroDiagram() {
  const still = useReducedMotion();
  const oldTeeth = teeth(LEGACY_KEY);
  const newTeeth = teeth(PROVEN_KEY);
  // Deterministic scatter for the old key's byte cells (no Math.random —
  // stable across renders and tests).
  const cells = Array.from({ length: 12 }, (_, i) => ({
    x: 100 + i * 16,
    dx: ((i % 4) - 1.5) * 34,
    dy: (Math.floor(i / 4) - 1) * 30 + 22,
    v: LEGACY_KEY[(i * 53) % LEGACY_KEY.length],
  }));
  const draw = (delay: number) => ({
    initial: { pathLength: still ? 1 : 0 },
    animate: { pathLength: 1 },
    transition: { duration: 0.9, delay: still ? 0 : delay, ease: [0.65, 0, 0.35, 1] as const },
  });

  return (
    <div className="rk-hero-diagram" data-testid="hero-diagram" role="img"
      aria-label="Diagram: the old key, possessionProven false, shatters; one rotation, tx 322794CE, turns it into the new key, possessionProven true, proven">
      {/* Old key — grey, dashed, its byte cells scatter and fade. */}
      <div className="rk-hero-diagram__cell is-old">
        <svg viewBox="0 0 320 140" className="rk-hero-diagram__key" aria-hidden="true">
          <motion.circle cx="52" cy="70" r="30" fill="none" stroke="#4a463d" strokeWidth="2.5" strokeDasharray="6 4" {...draw(0)} />
          <motion.circle cx="52" cy="70" r="16" fill="none" stroke="#4a463d" strokeWidth="1.5" strokeDasharray="6 4" {...draw(0.1)} />
          <motion.line x1="82" y1="70" x2="300" y2="70" stroke="#4a463d" strokeWidth="2.5" strokeDasharray="6 4" {...draw(0.2)} />
          {TEETH_X.map((x, i) => (
            <motion.line key={x} x1={x} y1="70" x2={x} y2={70 + oldTeeth[i]}
              stroke="#4a463d" strokeWidth="2.5" strokeDasharray="6 4" {...draw(0.3 + i * 0.07)} />
          ))}
          {cells.map((c, i) => (
            <motion.rect key={i} x={c.x - 4} y="66" width="8" height="8"
              fill="#4a463d" opacity={0.25 + (c.v / 255) * 0.55}
              initial={still ? { x: c.dx, y: c.dy, opacity: 0.15 } : { x: 0, y: 0, opacity: 0.25 + (c.v / 255) * 0.55 }}
              animate={still ? undefined : { x: c.dx, y: c.dy, opacity: 0.15 }}
              transition={{ duration: 1, delay: 1.1 + i * 0.03, ease: [0.16, 1, 0.3, 1] }}
            />
          ))}
        </svg>
        <p className="rk-hero-diagram__label"><strong>old key</strong> · ML-DSA-87 · sha256…{LEGACY_KEY_FP.slice(0, 8)}…</p>
        <p className="rk-hero-diagram__state is-bad">possessionProven: false — half-protected, gates refuse it</p>
      </div>

      {/* One rotation — the recorded tx, a brass arrow that draws. */}
      <div className="rk-hero-diagram__cell is-mid">
        <svg viewBox="0 0 120 80" className="rk-hero-diagram__arrow" aria-hidden="true">
          <motion.path d="M 12 56 C 42 16, 78 16, 104 44" fill="none" stroke="var(--rk-brass)" strokeWidth="2.5"
            {...draw(0.9)} />
          <motion.path d="M 104 44 l -14 -4 M 104 44 l -2 14" fill="none" stroke="var(--rk-brass)" strokeWidth="2.5" strokeLinecap="round" {...draw(1.2)} />
        </svg>
        <p className="rk-hero-diagram__label"><strong>one rotation</strong></p>
        <p className="rk-hero-diagram__state">
          <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">tx {ROTATION_TX.slice(0, 8)}…</a>{' '}
          · height {ROTATION_HEIGHT.toLocaleString('en-US')}
        </p>
      </div>

      {/* New key — brass, solid, the PROVEN stamp lands on it. */}
      <div className="rk-hero-diagram__cell is-new">
        <svg viewBox="0 0 320 140" className="rk-hero-diagram__key" aria-hidden="true">
          <motion.circle cx="52" cy="70" r="30" fill="none" stroke="var(--rk-brass)" strokeWidth="3" {...draw(1.4)} />
          <motion.circle cx="52" cy="70" r="16" fill="none" stroke="var(--rk-brass)" strokeWidth="1.5" opacity="0.55" {...draw(1.5)} />
          <motion.line x1="82" y1="70" x2="300" y2="70" stroke="var(--rk-brass)" strokeWidth="3" strokeLinecap="round" {...draw(1.6)} />
          {TEETH_X.map((x, i) => (
            <motion.line key={x} x1={x} y1="70" x2={x} y2={70 + newTeeth[i]}
              stroke="var(--rk-brass)" strokeWidth="2.5" strokeLinecap="round" {...draw(1.7 + i * 0.07)} />
          ))}
          <motion.g
            initial={still ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 1.5 }}
            animate={still ? undefined : { opacity: 1, scale: 1 }}
            transition={{ delay: 2.4, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: '230px 34px' }}
          >
            <g transform="rotate(-8 230 34)">
              <rect x="178" y="14" width="104" height="40" rx="6" fill="var(--rk-ground)" fillOpacity="0.92" stroke="var(--rk-brass)" strokeWidth="2" />
              <text x="230" y="41" textAnchor="middle" fontSize="19" fontFamily="ui-monospace, monospace"
                letterSpacing="3" fontWeight="700" fill="var(--rk-brass-deep)">PROVEN</text>
            </g>
          </motion.g>
        </svg>
        <p className="rk-hero-diagram__label"><strong>new key</strong> · ML-DSA-87 · sha256…{PROVEN_KEY_FP.slice(0, 8)}…</p>
        <p className="rk-hero-diagram__state is-good">possessionProven: true — fully protected, gates accept it</p>
      </div>
    </div>
  );
}
