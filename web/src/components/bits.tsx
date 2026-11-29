import { animate, motion, useReducedMotion } from 'framer-motion';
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

export type FactRow = {
  label: string;
  value: React.ReactNode;
  /** Status for this row only — rendered in the fixed right column, never mid-sentence. */
  chip?: React.ReactNode;
  testid?: string;
  valueTestid?: string;
};

/**
 * FactRows — the one row system for every verification fact on the site
 * (key status, PoP, upgrade count, relayer, gate): label → value →
 * status chip in a fixed right column. The chip column is part of the
 * value cell's grid, so chips line up across rows and nothing strands
 * a badge or a period alone on a line.
 */
export function FactRows({ rows }: { rows: FactRow[] }) {
  return (
    <div className="rk-facts">
      {rows.map((r) => (
        <div className="rk-facts__row" key={r.label} data-testid={r.testid}>
          <span className="rk-facts__label">{r.label}</span>
          <span className="rk-facts__value" data-testid={r.valueTestid}>{r.value}</span>
          <span className="rk-facts__chip">{r.chip ?? null}</span>
        </div>
      ))}
    </div>
  );
}

/** Small state pill for the FactRows chip column (not a source Tag). */
export function State({ tone, children }: { tone: 'good' | 'bad' | 'muted'; children: React.ReactNode }) {
  return <span className={`rk-state rk-state--${tone}`}>{children}</span>;
}

/**
 * Count — the real value from the first paint. The old version started at
 * 0 and counted up once 60% in view, so any screenshot taken mid-flight
 * showed a wrong intermediate number ("8 of 90", "1,222", "2,181") that
 * read as a different sample. The number is now rendered at its final
 * value immediately; the animation runs only when the value itself
 * changes after mount (e.g. a live counter ticking up).
 */
export function Count({ to, className, format = (n: number) => Math.round(n).toLocaleString('en-US') }: {
  to: number; className?: string; format?: (n: number) => string;
}) {
  const still = useReducedMotion();
  const [val, setVal] = useState(to);
  const prevRef = useRef(to);
  useEffect(() => {
    if (prevRef.current === to) return;
    const from = prevRef.current;
    prevRef.current = to;
    if (still) { setVal(to); return; }
    const controls = animate(from, to, { duration: 1.2, ease: [0.16, 1, 0.3, 1], onUpdate: setVal });
    return () => controls.stop();
  }, [to, still]);
  return <span className={className}>{format(val)}</span>;
}

/**
 * Rise — word-by-word rise on scroll into view. `plain` renders the text
 * statically, fully visible on the first paint: the hero H1 used the
 * animated version, so on the first paint the second line showed only the
 * tops of its letters (the words were still at y:105% inside their masks).
 * Above-the-fold headings must never hide on first paint.
 */
export function Rise({ text, as = 'h2', className, delay = 0, muted, plain = false }: {
  text: string; as?: 'h1' | 'h2' | 'h3' | 'p'; className?: string; delay?: number; muted?: string; plain?: boolean;
}) {
  const still = useReducedMotion();
  const TagEl = motion[as] as typeof motion.h2;
  if (plain) {
    return (
      <TagEl className={className} initial={false} aria-label={muted ? `${text} ${muted}` : text}>
        {text}
        {muted && (<><br /><span className="rk-muted">{muted}</span></>)}
      </TagEl>
    );
  }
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
