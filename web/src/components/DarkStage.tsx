import { useScroll, useTransform } from 'framer-motion';
import { useRef } from 'react';
import { EXPLORER_TX, KEY_BYTES_LEN, PROVEN_KEY_FP, ROTATION_HEIGHT, ROTATION_TX } from '../config';
import { KEY_BYTES } from '../data/provenKey';
import { ByteField } from './ByteField';
import { KeyTurn } from './KeyTurn';
import { Rise } from './bits';

/**
 * The dark stage — its own section, after the timeline. The timeline tells
 * the story (the old key shatters → the account is proven); this section
 * is the artefact up close: the new key itself, byte by byte, on a
 * full-bleed dark stage. The brass key draws and turns once, the 2,592
 * real bytes reveal row by row with scroll. A different composition from
 * the timeline's vertical scenes and the hero's flat side-by-side keys:
 * here the key stands vertical and turns, and the bytes are a living
 * field you can hover. All motion is transform/opacity only.
 */
export function DarkStage() {
  const stageRef = useRef<HTMLElement>(null);
  const { scrollYProgress: stageProgress } = useScroll({ target: stageRef, offset: ['start end', 'end start'] });
  // The field is never blank: it is 90% revealed the moment the section
  // enters view and completes within the first third of the scroll — the
  // old 0.25 start left the field three-quarters black on first sight.
  const reveal = useTransform(stageProgress, [0, 0.3], [0.9, 1]);

  return (
    <section className="rk-darkstage" ref={stageRef} data-testid="dark-stage">
      <div className="rk-wrap">
        <Rise as="h2" className="rk-h2 rk-h2--light" text="The new key, byte by byte." />
        <p className="rk-lead">
          Rotation is dual-signed — the old key and the new key both sign
          the rotation message — and the transaction itself is hybrid-signed
          by the old key. The new key is
          a {KEY_BYTES_LEN}-byte ML-DSA-87 key — its bytes are the field
          below, alive. Hover a cell to inspect it.
        </p>
        <div className="rk-darkstage__key">
          <KeyTurn />
        </div>
        <div className="rk-darkstage__field">
          <ByteField bytes={KEY_BYTES} dark reveal={reveal} label="The proven key — 2,592 bytes, ML-DSA-87. Hover a cell to inspect it." />
        </div>
        <p className="rk-darkstage__facts">
          {KEY_BYTES_LEN.toLocaleString('en-US')} bytes · ML-DSA-87 · sha256…{PROVEN_KEY_FP} ·{' '}
          installed by rotation{' '}
          <a href={`${EXPLORER_TX}${ROTATION_TX}`} target="_blank" rel="noreferrer">{ROTATION_TX.slice(0, 8)}…{ROTATION_TX.slice(-6)}</a>{' '}
          (height {ROTATION_HEIGHT.toLocaleString('en-US')})
        </p>
      </div>
    </section>
  );
}
