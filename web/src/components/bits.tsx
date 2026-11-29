import { animate, motion, useInView, useReducedMotion } from 'framer-motion';
import { Fragment, useEffect, useRef, useState } from 'react';

export type TagKind = 'LIVE' | 'RECORDED' | 'ILLUSTRATION' | 'SNAPSHOT';

export function Tag({ kind, title }: { kind: TagKind; title?: string }) {
  return (
    <span className={`rk-tag rk-tag--${kind.toLowerCase()}`} title={title} data-testid={`tag-${kind.toLowerCase()}`}>
      {kind === 'LIVE' && <i className="rk-dot" aria-hidden />}
      {kind === 'SNAPSHOT' ? 'Recorded snapshot' : kind[0] + kind.slice(1).toLowerCase()}
    </span>
  );
}

export function Count({ to, className, format = (n: number) => Math.round(n).toLocaleString('en-US') }: {
  to: number; className?: string; format?: (n: number) => string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const still = useReducedMotion();
  const [val, setVal] = useState(still ? to : 0);
  useEffect(() => {
    if (!seen) return;
    if (still) { setVal(to); return; }
    const controls = animate(0, to, { duration: 1.6, ease: [0.16, 1, 0.3, 1], onUpdate: setVal });
    return () => controls.stop();
  }, [seen, to, still]);
  return <span ref={ref} className={className}>{format(val)}</span>;
}

export function Rise({ text, as = 'h2', className, delay = 0, muted }: {
  text: string; as?: 'h1' | 'h2' | 'h3' | 'p'; className?: string; delay?: number; muted?: string;
}) {
  const still = useReducedMotion();
  const TagEl = motion[as] as typeof motion.h2;
  const words = text.split(' ');
  const mwords = muted ? muted.split(' ') : [];
  const renderWord = (word: string, i: number, isMuted: boolean) => (
    <span key={`${i}-${word}-${isMuted}`} className="rk-rise-mask">
      <motion.span
        className={isMuted ? 'rk-muted' : undefined}
        style={{ display: 'inline-block' }}
        variants={{
          hide: { y: '105%' },
          show: { y: '0%', transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1], delay: delay + i * 0.045 } },
        }}
      >
        {word}
      </motion.span>
    </span>
  );
  return (
    <TagEl
      className={className}
      initial={still ? 'show' : 'hide'}
      whileInView="show"
      viewport={{ once: true, amount: 0.4 }}
      aria-label={muted ? `${text} ${muted}` : text}
    >
      <span aria-hidden>
        {words.map((w, i) => (
          <Fragment key={`w-${i}`}>
            {/* Real space text nodes between word masks: without them
                textContent collapses to "Turnthekey.Proveit." (breaks
                getByText) and words can only separate via a CSS margin. */}
            {i > 0 && ' '}
            {renderWord(w, i, false)}
          </Fragment>
        ))}
        {muted && <br className="rk-rise-br" />}
        {mwords.map((w, i) => (
          <Fragment key={`m-${i}`}>
            {i > 0 && ' '}
            {renderWord(w, words.length + i, true)}
          </Fragment>
        ))}
      </span>
    </TagEl>
  );
}

const DRAW = { off: { strokeDashoffset: 1 }, on: { strokeDashoffset: 0 } };

export function SvgCheck({ on }: { on: boolean }) {
  const still = useReducedMotion();
  const v = on || still;
  return (
    <svg viewBox="0 0 40 40" className="rk-check" aria-hidden>
      <circle cx="20" cy="20" r="17" className="rk-check__track" />
      <motion.circle cx="20" cy="20" r="17" className="rk-check__ring" pathLength={1} strokeDasharray="1 1"
        variants={DRAW} initial={still ? 'on' : 'off'} animate={v ? 'on' : 'off'}
        transition={{ duration: 0.7, ease: [0.65, 0, 0.35, 1] }} style={{ rotate: -90, transformOrigin: '50% 50%' }} />
      <motion.path d="M12.5 20.5 18 26l10-11" className="rk-check__tick" pathLength={1} strokeDasharray="1 1"
        variants={DRAW} initial={still ? 'on' : 'off'} animate={v ? 'on' : 'off'}
        transition={{ duration: 0.4, delay: v && !still ? 0.55 : 0 }} />
    </svg>
  );
}
