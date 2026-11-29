import { motion, useReducedMotion } from 'framer-motion';
import { KEY_BYTES } from '../data/provenKey';

/**
 * The Rekey brand mark: an ML-DSA-87 key drawn from the real key bytes of
 * rotation 322794CE… (teeth lengths come from the key itself, not a stock
 * icon). It draws itself once (stroke-dash), turns 90° slowly — the key
 * turn — and locks with a brass PROVEN stamp. Reduced motion renders the
 * final state with no animation. All motion is transform/opacity only.
 */
const TEETH_Y = [320, 348, 376, 404, 428, 448];

export function KeyTurn({ bytes = KEY_BYTES }: { bytes?: Uint8Array }) {
  const still = useReducedMotion();
  const teeth = TEETH_Y.map((_, i) => 18 + (bytes[(i * 371) % bytes.length] % 44));
  const draw = (delay: number) => ({
    initial: { pathLength: still ? 1 : 0 },
    whileInView: { pathLength: 1 },
    viewport: { once: true, amount: 0.6 },
    transition: { duration: 1.1, delay: still ? 0 : delay, ease: [0.65, 0, 0.35, 1] as const },
  });
  return (
    <svg viewBox="0 0 520 520" className="rk-keyturn" role="img"
      aria-label="The ML-DSA-87 key from rotation 322794CE: drawn, turned once, locked proven"
      data-testid="keyturn">
      <motion.g
        style={{ transformOrigin: '170px 170px' }}
        initial={{ rotate: still ? 90 : 0 }}
        whileInView={{ rotate: 90 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 1.8, delay: still ? 0 : 1.4, ease: [0.65, 0, 0.35, 1] }}
      >
        <motion.circle cx="170" cy="170" r="56" fill="none" stroke="var(--rk-brass)" strokeWidth="3" {...draw(0)} />
        <motion.circle cx="170" cy="170" r="36" fill="none" stroke="var(--rk-brass)" strokeWidth="1.5" opacity="0.55" {...draw(0.15)} />
        <motion.line x1="170" y1="226" x2="170" y2="460" stroke="var(--rk-brass)" strokeWidth="3" strokeLinecap="round" {...draw(0.3)} />
        {TEETH_Y.map((y, i) => (
          <motion.line key={y} x1="170" y1={y} x2={170 + teeth[i]} y2={y}
            stroke="var(--rk-brass)" strokeWidth="2.5" strokeLinecap="round" {...draw(0.45 + i * 0.08)} />
        ))}
      </motion.g>
      <motion.g
        initial={{ opacity: still ? 1 : 0, scale: still ? 1 : 1.5 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ delay: still ? 0 : 3.2, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        style={{ transformOrigin: '330px 325px' }}
      >
        <g transform="rotate(-8 330 325)">
          <rect x="252" y="303" width="156" height="44" rx="6" fill="var(--rk-ground)" fillOpacity="0.85" stroke="var(--rk-brass)" strokeWidth="2" />
          <text x="330" y="333" textAnchor="middle" fontSize="21" fontFamily="ui-monospace, monospace"
            letterSpacing="4" fontWeight="700" fill="var(--rk-brass)">PROVEN</text>
        </g>
      </motion.g>
    </svg>
  );
}
