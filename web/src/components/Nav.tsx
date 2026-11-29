import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'framer-motion';
import { useState } from 'react';
import { Link } from 'react-router-dom';

const LINKS: readonly [string, string][] = [
  ['How it works', '#story'],
  ['Before / after', '#shatter'],
  ['Proof', '#proof'],
  ['Verify', '#verify'],
];

export function Nav() {
  const { scrollY } = useScroll();
  const [pill, setPill] = useState(false);
  const [open, setOpen] = useState(false);
  useMotionValueEvent(scrollY, 'change', (y) => setPill(y > 40));
  return (
    <>
      <motion.header className={`rk-nav ${pill ? 'is-pill' : ''}`} layout transition={{ type: 'spring', stiffness: 300, damping: 34 }}>
        <Link to="/" className="rk-nav__brand">Rekey<span className="rk-nav__brand-dot">.</span></Link>
        <nav className="rk-nav__links" aria-label="Sections">
          {LINKS.map(([label, href]) => <a key={href} href={href}>{label}</a>)}
        </nav>
        <div className="rk-nav__end">
          <span className="rk-nav__net"><i className="rk-dot" />Testnet · Diana</span>
          <Link className="rk-btn rk-btn--primary rk-btn--sm" to="/app"><span>Check an address</span></Link>
          <button className="rk-nav__menu" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}><i /><i /></button>
        </div>
      </motion.header>
      <AnimatePresence>
        {open && (
          <motion.div className="rk-sheet"
            initial={{ clipPath: 'circle(0% at 92% 4%)' }}
            animate={{ clipPath: 'circle(150% at 92% 4%)' }}
            exit={{ clipPath: 'circle(0% at 92% 4%)' }}
            transition={{ duration: 0.55, ease: [0.65, 0, 0.35, 1] }}>
            <button className="rk-sheet__close" onClick={() => setOpen(false)}>Close</button>
            {LINKS.map(([label, href], i) => (
              <motion.a key={href} href={href} onClick={() => setOpen(false)}
                initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 + i * 0.06 }}>
                {label}
              </motion.a>
            ))}
            <Link className="rk-btn rk-btn--light" to="/app" onClick={() => setOpen(false)}><span>Check an address</span></Link>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
