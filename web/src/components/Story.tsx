import { motion, useMotionValueEvent, useScroll, useTransform } from 'framer-motion';
import { useRef, useState, type ReactNode } from 'react';

export function Story({ steps, preview }: { steps: [string, string][]; preview: (step: number) => ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const [step, setStep] = useState(0);
  useMotionValueEvent(scrollYProgress, 'change', (p) =>
    setStep(Math.min(steps.length - 1, Math.floor(p * (steps.length + 0.0001)))),
  );
  const bar = useTransform(scrollYProgress, [0, 1], [0, 1]);
  return (
    <section ref={ref} className="rk-story" id="story">
      <div className="rk-story__pin">
        <div className="rk-wrap rk-story__grid">
          <div className="rk-story__copy">
            <h2 className="rk-h2">From refused to proven, in one rotation.</h2>
            <div className="rk-story__track">
              <motion.div className="rk-story__bar" style={{ scaleY: bar }} />
              {steps.map(([h, p], i) => (
                <motion.div key={h} className={`rk-story__step ${i === step ? 'is-on' : ''}`} animate={{ opacity: i === step ? 1 : 0.28 }}>
                  <span className="rk-story__n">{i + 1}</span>
                  <h3>{h}</h3>
                  <motion.p initial={false} animate={{ height: i === step ? 'auto' : 0, opacity: i === step ? 1 : 0 }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}>{p}</motion.p>
                </motion.div>
              ))}
            </div>
          </div>
          <div className="rk-story__preview" data-testid="story-preview" aria-live="polite">
            {preview(step)}
          </div>
        </div>
      </div>
    </section>
  );
}
