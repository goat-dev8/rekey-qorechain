import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import {
  EXPLORER_TX, GATE_REJECT_REASON, LEGACY_KEY_FP, PROVEN_KEY_FP,
  ROTATION_HEIGHT, ROTATION_TX,
} from '../config';
import { KEY_BYTES as LEGACY_KEY } from '../data/legacyKey';
import { KEY_BYTES as PROVEN_KEY } from '../data/provenKey';

/**
 * The hero — an interactive rotation diagram, and the hero's star. The big
 * G1 title supports it; the diagram carries the idea and takes the full
 * width, with the three steps in a row below it. Three steps, each a
 * real <button> (keyboard-accessible, default browser cursor only):
 *  1 Rejected — the old key (real legacy key bytes) is refused: the gate
 *    stays closed with PopGate's real revert reason.
 *  2 Rotate — the "Rotate key" button runs the animation: the old key
 *    shatters, the new key (real proven key bytes) is born.
 *  3 Proven — the new key lands with a PROVEN stamp, the gate opens,
 *    possessionProven=true, the recorded rotation tx as evidence.
 * The current stage is always visible: the step list shows which step is
 * active and which are done, and a status line says what happened and
 * what has not happened yet. All motion is transform/opacity only
 * (stroke-dash draw + scatter + stamp + gate bars); reduced motion
 * renders each stage's final state with no animation. The keys here lie
 * flat and read left to right — a different composition from the
 * timeline's vertical scenes and the dark stage's vertical turning key.
 */
type Stage = 'rejected' | 'rotating' | 'proven';

const TEETH_X = [120, 155, 190, 225, 260, 290];

function teeth(bytes: Uint8Array) {
  return TEETH_X.map((_, i) => 20 + (bytes[(i * 371) % bytes.length] % 50));
}

const STEPS: { n: 1 | 2 | 3; title: string; stage: Stage; text: string }[] = [
  {
    n: 1, title: 'Rejected', stage: 'rejected',
    text: 'The old key never proved possession. PoP-gated apps refuse it — the gate stays closed.',
  },
  {
    n: 2, title: 'Rotate', stage: 'rotating',
    text: 'One rotation, dual-signed by the old and new keys. The old key shatters; the new key is born.',
  },
  {
    n: 3, title: 'Proven', stage: 'proven',
    text: `The new key proves possession. The gate opens — the same account, fully protected. Rotation ${ROTATION_TX.slice(0, 8)}…`,
  },
];

const STATUS: Record<Stage, string> = {
  rejected: 'Now: the old key is refused — the gate is closed. Nothing has rotated yet.',
  rotating: 'Now: rotating — the old key shatters, the new key is born.',
  proven: 'Now: proven — the gate is open. The rotation is recorded on chain.',
};

export function HeroDiagram() {
  const [stage, setStage] = useState<Stage>('rejected');
  const still = useReducedMotion() ?? false;
  const oldTeeth = teeth(LEGACY_KEY);
  const newTeeth = teeth(PROVEN_KEY);
  // Deterministic scatter for the old key's byte cells (no Math.random —
  // stable across renders and tests).
  const cells = Array.from({ length: 12 }, (_, i) => ({
    x: 100 + i * 16,
    dx: ((i % 4) - 1.5) * 34,
    dy: (Math.floor(i / 4) - 1) * 30 + 22,
    v: LEGACY_KEY[(i * 53) % LEGACY_KEY.length],
    base: 0.35 + (LEGACY_KEY[(i * 53) % LEGACY_KEY.length] / 255) * 0.55,
  }));

  // Rotating runs the animation, then lands on proven.
  useEffect(() => {
    if (stage !== 'rotating') return;
    const t = setTimeout(() => setStage('proven'), 3000);
    return () => clearTimeout(t);
  }, [stage]);

  function goTo(n: 1 | 2 | 3) {
    if (n === 1) setStage('rejected');
    else if (n === 3) setStage('proven');
    else if (stage === 'proven') {
      // Re-run from the end: reset first, then rotate, so the shatter
      // and the birth are visible again instead of jumping mid-state.
      setStage('rejected');
      setTimeout(() => setStage('rotating'), 150);
    } else setStage('rotating');
  }

  const draw = (delay: number) => ({
    initial: { pathLength: still ? 1 : 0 },
    animate: { pathLength: 1 },
    transition: { duration: 0.9, delay: still ? 0 : delay, ease: [0.65, 0, 0.35, 1] as const },
  });
  // The new key only exists once the rotation starts. Jumped to directly
  // (step 3) it appears fully drawn; rotated to, it draws.
  const drawNew = (delay: number) => ({
    initial: { pathLength: stage === 'proven' || still ? 1 : 0 },
    animate: { pathLength: 1 },
    transition: { duration: 0.9, delay: still ? 0 : delay, ease: [0.65, 0, 0.35, 1] as const },
  });
  const dur = (d: number) => (still ? 0 : d);

  return (
    <div className="rk-hero-stage" data-testid="hero-diagram">
      <div className="rk-hero-diagram">
        {/* Zone A — the old key + the closed gate. */}
        <motion.div className="rk-hero-diagram__cell is-old"
          animate={{ opacity: stage === 'proven' ? 0.45 : 1 }} transition={{ duration: dur(0.5) }}>
          <svg viewBox="0 0 320 200" className="rk-hero-diagram__key" aria-hidden="true">
            <motion.circle cx="56" cy="90" r="42" fill="none" stroke="#4a463d" strokeWidth="5" strokeDasharray="6 4" {...draw(0)} />
            <motion.circle cx="56" cy="90" r="24" fill="none" stroke="#4a463d" strokeWidth="2.5" strokeDasharray="6 4" {...draw(0.1)} />
            <motion.line x1="98" y1="90" x2="300" y2="90" stroke="#4a463d" strokeWidth="5" strokeDasharray="6 4" {...draw(0.2)} />
            {TEETH_X.map((x, i) => (
              <motion.line key={x} x1={x} y1="90" x2={x} y2={90 + oldTeeth[i]}
                stroke="#4a463d" strokeWidth="4.5" strokeDasharray="6 4" {...draw(0.3 + i * 0.07)} />
            ))}
            {cells.map((c, i) => (
              <motion.rect key={i} x={c.x - 7} y="83" width="14" height="14" fill="#4a463d"
                initial={{ x: 0, y: 0, opacity: c.base }}
                animate={{
                  x: stage === 'rejected' ? 0 : c.dx,
                  y: stage === 'rejected' ? 0 : c.dy,
                  opacity: stage === 'rejected' ? c.base : 0.15,
                }}
                transition={{ duration: dur(1), delay: stage === 'rotating' ? 0.6 : 0, ease: [0.16, 1, 0.3, 1] }}
              />
            ))}
          </svg>
          <Gate open={false} still={still} testid="hero-gate-old" />
          <p className="rk-hero-diagram__label"><strong>old key</strong> · ML-DSA-87 · half-protected</p>
          <p className="rk-hero-diagram__state is-bad">possessionProven: false</p>
          <p className="rk-hero-diagram__fp">sha256…{LEGACY_KEY_FP.slice(0, 8)}…</p>
          {stage === 'rejected' && (
            <p className="rk-hero-diagram__reason" data-testid="hero-reject-reason">“{GATE_REJECT_REASON}”</p>
          )}
        </motion.div>

        {/* Zone B — the rotation itself. */}
        <div className="rk-hero-diagram__cell is-mid">
          <svg viewBox="0 0 120 80" className="rk-hero-diagram__arrow" aria-hidden="true">
            <motion.path d="M 12 56 C 42 16, 78 16, 104 44" fill="none" stroke="var(--rk-brass)" strokeWidth="2.5"
              initial={{ pathLength: still ? 1 : 0 }} animate={{ pathLength: 1 }}
              transition={{ duration: 0.9, delay: still ? 0 : 0.9, ease: [0.65, 0, 0.35, 1] }} />
            <motion.path d="M 104 44 l -14 -4 M 104 44 l -2 14" fill="none" stroke="var(--rk-brass)" strokeWidth="2.5" strokeLinecap="round"
              initial={{ pathLength: still ? 1 : 0 }} animate={{ pathLength: 1 }}
              transition={{ duration: 0.9, delay: still ? 0 : 1.2, ease: [0.65, 0, 0.35, 1] }} />
          </svg>
          <button type="button" className="rk-btn rk-btn--primary" data-testid="hero-rotate-button"
            onClick={() => goTo(2)} disabled={stage !== 'rejected'}>
            <span>{stage === 'rejected' ? 'Rotate key' : stage === 'rotating' ? 'Rotating…' : 'Rotated ✓'}</span>
          </button>
          <p className="rk-hero-diagram__label"><strong>one rotation</strong></p>
          <p className="rk-hero-diagram__state">
            <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">tx {ROTATION_TX.slice(0, 8)}…</a>{' '}
            · height {ROTATION_HEIGHT.toLocaleString('en-US')}
          </p>
        </div>

        {/* Zone C — the new key + the gate that opens. */}
        <motion.div className="rk-hero-diagram__cell is-new"
          animate={{ opacity: stage === 'rejected' ? 0.6 : 1 }} transition={{ duration: dur(0.5) }}>
          {stage === 'rejected' ? (
            <svg viewBox="0 0 320 200" className="rk-hero-diagram__key" aria-hidden="true">
              <circle cx="56" cy="90" r="42" fill="none" stroke="#4a463d" strokeWidth="4" strokeDasharray="6 4" opacity="0.7" />
              <circle cx="56" cy="90" r="24" fill="none" stroke="#4a463d" strokeWidth="2.5" strokeDasharray="6 4" opacity="0.7" />
              <line x1="98" y1="90" x2="300" y2="90" stroke="#4a463d" strokeWidth="4" strokeDasharray="6 4" opacity="0.7" />
              <text x="190" y="185" textAnchor="middle" fontSize="13" fontFamily="ui-monospace, monospace" fill="#4a463d">not yet rotated</text>
            </svg>
          ) : (
            <svg viewBox="0 0 320 200" className="rk-hero-diagram__key" aria-hidden="true">
              <motion.circle cx="56" cy="90" r="42" fill="none" stroke="var(--rk-brass)" strokeWidth="5" {...drawNew(0)} />
              <motion.circle cx="56" cy="90" r="24" fill="none" stroke="var(--rk-brass)" strokeWidth="2.5" opacity="0.55" {...drawNew(0.1)} />
              <motion.line x1="98" y1="90" x2="300" y2="90" stroke="var(--rk-brass)" strokeWidth="5" strokeLinecap="round" {...drawNew(0.2)} />
              {TEETH_X.map((x, i) => (
                <motion.line key={x} x1={x} y1="90" x2={x} y2={90 + newTeeth[i]}
                  stroke="var(--rk-brass)" strokeWidth="4.5" strokeLinecap="round" {...drawNew(0.3 + i * 0.07)} />
              ))}
              <motion.g
                initial={{ opacity: stage === 'proven' || still ? 1 : 0, scale: stage === 'proven' || still ? 1 : 1.5 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: still ? 0 : 1, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                style={{ transformOrigin: '230px 34px' }}
                data-testid="hero-stamp"
              >
                <g transform="rotate(-8 230 34)">
                  <rect x="178" y="14" width="104" height="40" rx="6" fill="var(--rk-ground)" fillOpacity="0.92" stroke="var(--rk-brass)" strokeWidth="2" />
                  <text x="230" y="41" textAnchor="middle" fontSize="19" fontFamily="ui-monospace, monospace"
                    letterSpacing="3" fontWeight="700" fill="var(--rk-brass-deep)">PROVEN</text>
                </g>
              </motion.g>
            </svg>
          )}
          <Gate open={stage === 'proven'} still={still} testid="hero-gate-new" />
          <p className="rk-hero-diagram__label"><strong>new key</strong> · ML-DSA-87 · fully protected</p>
          <p className="rk-hero-diagram__state is-good">possessionProven: true</p>
          <p className="rk-hero-diagram__fp">sha256…{PROVEN_KEY_FP.slice(0, 8)}…</p>
        </motion.div>
      </div>

      <p className="rk-hero-diagram__status" aria-live="polite" data-testid="hero-status">{STATUS[stage]}</p>

      {/* The steps, beside the diagram: each is a button, and the active
          one is marked — the state is never a guess. */}
      <div className="rk-hero-steps__col">
        <p className="rk-hero-steps__k">Three steps — click any step.</p>
        <ol className="rk-hero-steps" aria-label="The rotation in three steps">
        {STEPS.map((s) => {
          const active = s.stage === stage;
          const done = (s.n === 1 && stage !== 'rejected') || (s.n === 2 && stage === 'proven');
          return (
            <li key={s.n}>
              <button type="button" className={`rk-hero-step${active ? ' is-active' : ''}${done ? ' is-done' : ''}`}
                onClick={() => goTo(s.n)} aria-current={active ? 'step' : undefined} data-testid={`hero-step-${s.n}`}>
                <span className="rk-hero-step__head">
                  <span className="rk-hero-step__n">{done ? '✓' : `0${s.n}`}</span>
                  <strong>{s.title}</strong>
                </span>
                <span className="rk-hero-step__text">{s.text}</span>
              </button>
            </li>
          );
        })}
        </ol>
      </div>
    </div>
  );
}

/** The app gate: a doorway with bars and a lock. Closed, the bars are down
 *  and the lock is on; open, the bars slide up and fade and the lock goes
 *  away. Transform/opacity only. */
function Gate({ open, still, testid }: { open: boolean; still: boolean; testid: string }) {
  const dur = still ? 0 : 0.6;
  return (
    <div className="rk-hero-gate" data-testid={testid} data-open={open}>
      <svg viewBox="0 0 80 120" className="rk-hero-gate__svg" aria-hidden="true">
        <rect x="6" y="6" width="68" height="108" rx="4" fill="none" stroke="#4a463d" strokeWidth="2" />
        <motion.g
          initial={{ y: open ? -32 : 0, opacity: open ? 0 : 1 }}
          animate={{ y: open ? -32 : 0, opacity: open ? 0 : 1 }}
          transition={{ duration: dur }}
        >
          <line x1="24" y1="14" x2="24" y2="106" stroke="#4a463d" strokeWidth="2.5" />
          <line x1="40" y1="14" x2="40" y2="106" stroke="#4a463d" strokeWidth="2.5" />
          <line x1="56" y1="14" x2="56" y2="106" stroke="#4a463d" strokeWidth="2.5" />
        </motion.g>
        <motion.g
          initial={{ opacity: open ? 0 : 1 }}
          animate={{ opacity: open ? 0 : 1 }}
          transition={{ duration: dur }}
        >
          <rect x="30" y="62" width="20" height="16" rx="3" fill="#4a463d" />
          <path d="M 34 62 v -6 a 6 6 0 0 1 12 0 v 6" fill="none" stroke="#4a463d" strokeWidth="2.5" />
        </motion.g>
      </svg>
      <p className="rk-hero-gate__label">gate: {open ? 'open' : 'closed'}</p>
    </div>
  );
}
