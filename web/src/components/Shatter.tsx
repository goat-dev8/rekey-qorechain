import { motion, useScroll, useTransform, type MotionValue } from 'framer-motion';
import { useRef } from 'react';
import { KEY_BYTES as LEGACY_KEY } from '../data/legacyKey';
import { KEY_BYTES } from '../data/provenKey';
import { Rise, Tag } from './bits';

/** Scroll-scrubbed shatter: the legacy key disperses, the proven key holds. */
export function Shatter() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const scatter = useTransform(scrollYProgress, [0.25, 0.75], [0, 1]);
  return (
    <section ref={ref} className="rk-shatter" id="shatter">
      <div className="rk-wrap">
        <Rise as="h2" className="rk-h2" text="One key shatters. The other holds." />
        <p className="rk-lead">
          Both panels draw real bytes from the same rotation transaction. The old
          key was registered without a proof of possession — gates refuse it. The
          new key proves possession, and the same gates accept it.
        </p>
        <div className="rk-shatter__grid">
          <ShatterPanel title="Before — the old key" tag="RECORDED" bytes={LEGACY_KEY} scatter={scatter} holds={false} />
          <ShatterPanel title="After — the proven key" tag="RECORDED" bytes={KEY_BYTES} scatter={scatter} holds />
        </div>
        <p className="rk-note">
          Bytes from rotation tx <a href="https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D" target="_blank" rel="noreferrer">322794CE…52492D</a> ·
          testnet, 2026-11-29 · height 10940416.
        </p>
      </div>
    </section>
  );
}

function ShatterPanel({ title, tag, bytes, scatter, holds }: {
  title: string; tag: 'RECORDED'; bytes: Uint8Array;
  scatter: MotionValue<number>; holds: boolean;
}) {
  // 2,592 bytes -> 24 x 18 sample grid (every 6th byte) for a light scrub.
  const cells = Array.from({ length: 24 * 18 }, (_, k) => bytes[(k * 6) % bytes.length]);
  return (
    <div className={`rk-shatter__panel ${holds ? 'is-hold' : 'is-brittle'}`}>
      <div className="rk-shatter__head">
        <h3>{title}</h3>
        <Tag kind={tag} title="Taken verbatim from the rotation transaction" />
      </div>
      <div className="rk-shatter__field" aria-hidden>
        {cells.map((v, i) => (
          <ShatterCell key={i} v={v} i={i} scatter={scatter} holds={holds} />
        ))}
      </div>
      <p className="rk-shatter__verdict">{holds ? 'possessionProven: true — gates accept it.' : 'possessionProven: false — gates refuse it.'}</p>
    </div>
  );
}

function ShatterCell({ v, i, scatter, holds }: {
  v: number; i: number; scatter: MotionValue<number>; holds: boolean;
}) {
  const cx = (i % 24) - 11.5;
  const cy = Math.floor(i / 24) - 8.5;
  const ang = Math.atan2(cy, cx);
  const dist = Math.hypot(cx, cy);
  const x = useTransform(scatter, (s) => (holds ? 0 : Math.cos(ang) * s * dist * 9));
  const y = useTransform(scatter, (s) => (holds ? 0 : Math.sin(ang) * s * dist * 9 + s * 26));
  const opacity = useTransform(scatter, (s) => (holds ? 1 : 1 - s * 0.85));
  const rotate = useTransform(scatter, (s) => (holds ? 0 : s * (i % 2 === 0 ? 140 : -140)));
  return (
    <motion.span
      className="rk-shatter__cell"
      style={{ x, y, opacity, rotate, backgroundColor: `rgba(22,21,19,${(0.25 + (v / 255) * 0.6).toFixed(2)})` }}
    />
  );
}
