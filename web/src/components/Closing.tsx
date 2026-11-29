import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { EXPLORER_TX, ROTATION_TX } from '../config';
import { Lattice } from './Lattice';
import { Rise } from './bits';

/**
 * Single-screen closing: one line + the action. The old version animated
 * marginInline/borderRadius with scroll (layout animation, jank-prone);
 * this one only fades and rises (transform/opacity).
 */
export function ExpandingCta() {
  return (
    <section className="rk-final">
      <motion.div className="rk-final__card" data-dark
        initial={{ opacity: 0, y: 32 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.4 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}>
        <Lattice variant="accent" spacing={30} intensity={0.9} scrollFollow={false} />
        <div className="rk-final__in">
          <Rise as="h2" className="rk-final__h" text="Check an address. See the proof." />
          <p className="rk-final__p">Paste an address. See the four values the chain returns. Upgrade from QoreX or the companion CLI — never from this page.</p>
          <Link to="/app" className="rk-btn rk-btn--light"><span>Check an address</span></Link>
        </div>
      </motion.div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="rk-footer">
      <div className="rk-wrap rk-footer__grid">
        <div>
          <p className="rk-footer__brand">Rekey.</p>
          <p>Turn one key into a proven key. Testnet only — qorechain-diana, EVM chain id 9800. No mainnet claims.</p>
        </div>
        <nav aria-label="Footer">
          <Link to="/">Landing</Link>
          <Link to="/app">Check an address</Link>
          <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">Rotation tx {ROTATION_TX.slice(0, 8)}…</a>
        </nav>
        <div>
          <p>This page never asks for a key or a secret. Rotation runs in QoreX&rsquo;s own key screen or the local companion CLI.</p>
        </div>
      </div>
    </footer>
  );
}
