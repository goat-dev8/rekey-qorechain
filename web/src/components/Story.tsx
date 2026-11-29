import { motion, useMotionValueEvent, useScroll, useTransform } from 'framer-motion';
import { useRef, useState } from 'react';
import { ByteField } from './ByteField';
import { KEY_BYTES } from '../data/provenKey';

/**
 * Pinned scroll story: the ByteField (the rotation's new key, 2,592 real
 * bytes) is revealed row by row with the scroll — a quarter of the rows are
 * visible at the top so the card is never blank — while the four steps
 * narrate half-protected → gate refusal → rotation → proven.
 *
 * The active step's paragraph lives in ONE fixed-height box and crossfades
 * with opacity only: the old per-step height animation shifted the layout
 * below on every step change, which aborted native smooth anchor scrolls
 * mid-flight and fed CLS.
 *
 * The optional `coda` renders after the pinned scene, inside the same
 * section — the before/after comparison is the story's last beat, not a
 * standalone section. The scroll progress is measured on the pin's own
 * scroll container, not the whole section, so the coda's height cannot
 * stretch the step math (the 4th step must be reached while pinned).
 */
export function Story({ steps, coda }: { steps: [string, string, string][]; coda?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const [step, setStep] = useState(0);
  useMotionValueEvent(scrollYProgress, 'change', (p) =>
    setStep(Math.min(steps.length - 1, Math.floor(p * (steps.length + 0.0001)))),
  );
  const bar = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const reveal = useTransform(scrollYProgress, [0, 1], [0.25, 1]);
  return (
    <section className="rk-story" id="story">
      <div ref={ref} className="rk-story__scroll">
        <div className="rk-story__pin">
        <div className="rk-wrap rk-story__grid">
          <div className="rk-story__copy">
            <h2 className="rk-h2">From refused to proven, in one rotation.</h2>
            <div className="rk-story__track">
              <motion.div className="rk-story__bar" style={{ scaleY: bar }} />
              {steps.map(([h], i) => (
                <motion.div key={h} className={`rk-story__step ${i === step ? 'is-on' : ''}`} animate={{ opacity: i === step ? 1 : 0.28 }}>
                  <span className="rk-story__n">{i + 1}</span>
                  <h3>{h}</h3>
                </motion.div>
              ))}
            </div>
            <div className="rk-story__para" aria-live="polite">
              <motion.p key={step} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35 }}>
                {steps[step][1]}
              </motion.p>
            </div>
          </div>
          <div className="rk-story__preview" data-testid="story-preview">
            <ByteField bytes={KEY_BYTES} reveal={reveal} label={steps[step][2]} />
          </div>
        </div>
        </div>
      </div>
      {coda}
    </section>
  );
}
