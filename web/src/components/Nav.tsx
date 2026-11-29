import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'framer-motion';
import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Link } from 'react-router-dom';

const LINKS: readonly [string, string][] = [
  ['How it works', '#story'],
  ['Before / after', '#shatter'],
  ['Proof', '#proof'],
  ['Verify', '#verify'],
];

// Without Lenis (reduced motion, or ?nolenis) the native smooth fragment
// scroll stalls partway — measured: it stops at scrollY 2331 on the way to
// #verify, because the pinned Story's expanding step text shifts the layout
// mid-animation and Chromium aborts the smooth scroll. Jump instantly
// instead (scroll-margin-top still clears the sticky nav). When Lenis runs
// it intercepts anchor clicks itself, so leave those alone.
function onAnchor(e: ReactMouseEvent<HTMLAnchorElement>) {
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && !location.search.includes('nolenis')) return;
  const href = e.currentTarget.getAttribute('href');
  if (!href || !href.startsWith('#')) return;
  const el = document.querySelector(href);
  if (!el) return;
  e.preventDefault();
  // 'instant', not 'auto': 'auto' inherits the CSS scroll-behavior:smooth
  // and stalls the same way the native anchor does.
  el.scrollIntoView({ behavior: 'instant' });
  history.replaceState(null, '', href);
}

export function Nav() {
  const { scrollY } = useScroll();
  const [pill, setPill] = useState(false);
  const [open, setOpen] = useState(false);
  useMotionValueEvent(scrollY, 'change', (y) => setPill(y > 40));
  return (
    <>
      {/* Plain <header>: the pill morph is pure CSS (see .rk-nav). The old
          framer-motion `layout` prop wrote inline transforms that overrode
          the CSS translateX(-50%) centering and pushed the pill off the
          right edge at wide viewports. */}
      <header className={`rk-nav ${pill ? 'is-pill' : ''}`}>
        <Link to="/" className="rk-nav__brand">Rekey<span className="rk-nav__brand-dot">.</span></Link>
        <nav className="rk-nav__links" aria-label="Sections">
          {LINKS.map(([label, href]) => <a key={href} href={href} onClick={onAnchor}>{label}</a>)}
        </nav>
        <div className="rk-nav__end">
          <span className="rk-nav__net"><i className="rk-dot" />Testnet · Diana</span>
          <Link className="rk-btn rk-btn--primary rk-btn--sm" to="/app"><span>Check an address</span></Link>
          <button className="rk-nav__menu" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}><i /><i /></button>
        </div>
      </header>
      <AnimatePresence>
        {open && (
          <motion.div className="rk-sheet"
            initial={{ clipPath: 'circle(0% at 92% 4%)' }}
            animate={{ clipPath: 'circle(150% at 92% 4%)' }}
            exit={{ clipPath: 'circle(0% at 92% 4%)' }}
            transition={{ duration: 0.55, ease: [0.65, 0, 0.35, 1] }}>
            <button className="rk-sheet__close" onClick={() => setOpen(false)}>Close</button>
            {LINKS.map(([label, href], i) => (
              <motion.a key={href} href={href} onClick={(e) => { setOpen(false); onAnchor(e); }}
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
