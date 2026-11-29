import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  EXPLORER_ADDRESS, EXPLORER_TX, POPGATE_ADDRESS, REGISTRY_ADDRESS,
  ROTATION_HEIGHT, ROTATION_TX,
} from '../config';
import { Lattice } from './Lattice';
import { Rise, Tag } from './bits';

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
      {/* Final proof line: the dead band between the CTA card and the footer
          now carries the three on-chain anchors, so no empty cream strip
          remains. All three are recorded (config.ts), not live-read. */}
      <p className="rk-final__proof">
        Rotation <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">{ROTATION_TX.slice(0, 8)}…</a>{' '}
        (height {ROTATION_HEIGHT.toLocaleString('en-US')}) · RekeyRegistry{' '}
        <a href={`${EXPLORER_ADDRESS}${REGISTRY_ADDRESS}`} target="_blank" rel="noreferrer">{REGISTRY_ADDRESS.slice(0, 10)}…</a>{' '}
        · PopGate{' '}
        <a href={`${EXPLORER_ADDRESS}${POPGATE_ADDRESS}`} target="_blank" rel="noreferrer">{POPGATE_ADDRESS.slice(0, 10)}…</a>{' '}
        <Tag kind="RECORDED" title="Recorded on Diana testnet, 2026-11-29" />
      </p>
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
          <p>This page never asks for a key or a secret. Rotation runs from QoreX&rsquo;s &ldquo;Rotate post-quantum key&rdquo; button or the local companion CLI.</p>
        </div>
      </div>
    </footer>
  );
}
