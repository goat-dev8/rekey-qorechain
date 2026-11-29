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
    initial: { pathLength: still ? 1 : 0, opacity: still ? 1 : 0 },
    whileInView: { pathLength: 1, opacity: 1 },
    viewport: { once: true, amount: 0.6 },
    transition: { duration: 0.9, delay: still ? 0 : delay, ease: [0.65, 0, 0.35, 1] as const },
  });
  const fade = (delay: number) => ({
    initial: { opacity: still ? 1 : 0 },
    whileInView: { opacity: 1 },
    viewport: { once: true, amount: 0.6 },
    transition: { duration: 0.6, delay: still ? 0 : delay },
  });
  return (
    <svg viewBox="0 100 520 372" className="rk-keyturn" role="img"
      aria-label="The ML-DSA-87 key from rotation 322794CE: drawn, turned once, locked proven"
      data-testid="keyturn">
      <defs>
        <linearGradient id="rk-brass-grad-turn" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d4a55a" />
          <stop offset="1" stopColor="#8a5a12" />
        </linearGradient>
      </defs>
      <motion.g
        style={{ transformOrigin: '170px 170px' }}
        initial={{ rotate: still ? 90 : 0 }}
        whileInView={{ rotate: 90 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 1.6, delay: still ? 0 : 0.9, ease: [0.65, 0, 0.35, 1] }}
      >
        <motion.circle cx="170" cy="170" r="56" fill="url(#rk-brass-grad-turn)" stroke="#d4a55a" strokeWidth="2" {...draw(0)} />
        <motion.circle cx="170" cy="170" r="44" fill="none" stroke="#f5f1e6" strokeWidth="1.5" opacity="0.5" {...fade(0.2)} />
        <motion.circle cx="170" cy="170" r="36" fill="var(--rk-dark)" {...fade(0.15)} />
        <motion.rect x="164" y="226" width="12" height="234" rx="6" fill="url(#rk-brass-grad-turn)" stroke="#d4a55a" strokeWidth="2" {...draw(0.3)} />
        {TEETH_Y.map((y, i) => (
          <motion.rect key={y} x="176" y={y} width={teeth[i]} height="10" rx="3"
            fill="#b7791f" stroke="#d4a55a" strokeWidth="1" {...draw(0.45 + i * 0.06)} />
        ))}
      </motion.g>
      <motion.g
        initial={{ opacity: still ? 1 : 0, scale: still ? 1 : 1.5 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ delay: still ? 0 : 2.2, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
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
