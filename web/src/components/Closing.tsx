import { motion, useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { Lattice } from './Lattice';
import { Rise } from './bits';

export function ExpandingCta() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'start start'] });
  const inset = useTransform(scrollYProgress, [0, 0.85], ['5%', '0%']);
  const radius = useTransform(scrollYProgress, [0, 0.85], [40, 0]);
  return (
    <section ref={ref} className="rk-final">
      <motion.div className="rk-final__card" style={{ marginInline: inset, borderRadius: radius }} data-dark>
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
          <a href="https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D" target="_blank" rel="noreferrer">Rotation tx 322794CE…</a>
        </nav>
        <div>
          <p>This page never asks for a key or a secret. Rotation runs in QoreX&rsquo;s own key screen or the local companion CLI.</p>
        </div>
      </div>
    </footer>
  );
}
