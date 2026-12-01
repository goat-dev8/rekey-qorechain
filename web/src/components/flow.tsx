import { ROTATION_TX } from '../config';

/**
 * The visible flow — the visitor's path from an address to a proven key,
 * as numbered steps with REAL states. Every state is computed from live
 * page state (address submitted? chain read back? key proven?), never
 * hardcoded: the brass line fills as the visitor actually progresses,
 * and step 4 is done because the rotation proof is on chain, not
 * because the visitor did anything.
 *
 * Rekey's flow identity: a turning brass key. The key above the steps
 * rotates 0° → 90° as the leading run of done steps grows — the same
 * turn the landing's hero diagram makes — and the connector line fills
 * brass behind it. No other project's mark is borrowed.
 */

export type FlowStepState = 'done' | 'current' | 'next';

export interface FlowStep {
  id: string;
  title: string;
  sub: string;
  state: FlowStepState;
  href: string;
}

export interface FlowInput {
  /** A valid address has been submitted for checking. */
  checked: boolean;
  /** A valid address is submitted and the chain read is in flight. */
  reading: boolean;
  /** The checked key's possession proof: true proven, false legacy, null unknown. */
  proven: boolean | null;
  /** A key status (live or snapshot) is on screen. */
  hasStatus: boolean;
  /** Whether any PQC key is registered for the checked address: false means
   *  no key at all (rotation is impossible — the first send registers one),
   *  null means unknown / no status on screen yet. */
  registered: boolean | null;
}

/** Pure step computation — unit-tested in __tests__/flow.test.tsx. */
export function computeFlowSteps({ checked, reading, proven, hasStatus }: FlowInput): FlowStep[] {
  return [
    {
      id: 'paste',
      title: 'Paste an address',
      sub: checked ? 'Address on the page' : 'No wallet, no secret',
      state: checked ? 'done' : 'current',
      href: '#check-key',
    },
    {
      id: 'read',
      title: 'Read the key',
      sub: hasStatus
        ? proven
          ? 'Proven ML-DSA-87 key'
          : 'Legacy key — no proof'
        : reading
          ? 'Reading from the chain…'
          : 'pqcKeyStatus, live from the chain',
      state: hasStatus ? 'done' : checked ? 'current' : 'next',
      href: '#check-key',
    },
    {
      id: 'rotate',
      title: 'Rotate & record if legacy',
      sub:
        proven === true
          ? 'Already proven — record it in the check tab'
          : proven === false
            ? 'Legacy — rotate in QoreX, then record it'
            : 'In QoreX or the CLI — never on this page',
      state: proven === true ? 'done' : proven === false ? 'current' : 'next',
      href: '#rotate',
    },
    {
      id: 'proof',
      title: 'Proof on chain',
      sub: `Rotation tx ${ROTATION_TX.slice(0, 8)}… on chain`,
      state: 'done',
      href: '#proof',
    },
  ];
}

function CheckMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden focusable="false">
      <path d="M4 10.5 8.5 15 16 5.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The brass key, turning as the flow completes. Rotation is the key's
 *  own motion (0° fresh → 90° done); the transform is compositor-only,
 *  and reduced motion renders the final angle with no transition. */
export function FlowKey({ progress }: { progress: number }) {
  return (
    <svg
      className="rk-flow__key"
      style={{ transform: `rotate(${progress * 90}deg)` }}
      viewBox="0 0 120 44"
      aria-hidden
      focusable="false"
    >
      <circle cx="22" cy="22" r="13" fill="none" stroke="currentColor" strokeWidth="4" />
      <line x1="35" y1="22" x2="108" y2="22" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <line x1="88" y1="22" x2="88" y2="34" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      <line x1="102" y1="22" x2="102" y2="34" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function FlowStepper({ steps }: { steps: FlowStep[] }) {
  const doneCount = steps.filter((s) => s.state === 'done').length;
  const current = steps.find((s) => s.state === 'current');
  // The brass line fills only across the leading run of done steps: a
  // done step 4 (proof on chain) never fills the line on its own.
  let run = 0;
  for (const s of steps) {
    if (s.state === 'done') run += 1;
    else break;
  }
  // Clamped: when every step is done the leading run counts the proof
  // step too (run = 4 of 4), and the line must stop at 100%.
  const progress = steps.length > 1 ? Math.min(1, run / (steps.length - 1)) : 0;
  return (
    <nav aria-label="Your path to a proven key" data-testid="flow-stepper" className="rk-flow">
      <div className="rk-flow__head">
        <FlowKey progress={progress} />
        <p className="rk-flow__status" role="status">
          {current
            ? `Step ${steps.indexOf(current) + 1} of ${steps.length} — ${current.title}. ${doneCount} of ${steps.length} done.`
            : `All ${steps.length} steps done — the key is proven and the proof is on chain.`}
        </p>
      </div>
      <div className="rk-flow__trackwrap">
        <span className="rk-flow__track" aria-hidden>
          <span className="rk-flow__fill" style={{ width: `${progress * 100}%` }} />
        </span>
        <ol className="rk-flow__list">
        {steps.map((step, i) => (
          <li key={step.id} className="rk-flow__item min-w-0">
            <a
              href={step.href}
              aria-current={step.state === 'current' ? 'step' : undefined}
              className="rk-flow__link"
              data-testid={`flow-step-${step.id}`}
            >
              <span
                className={`rk-flow__node ${step.state === 'done' ? 'rk-flow__node--done' : step.state === 'current' ? 'rk-flow__node--current' : 'rk-flow__node--next'}`}
                aria-hidden
              >
                {step.state === 'done' ? <CheckMark /> : <span>{i + 1}</span>}
              </span>
              <span className="rk-flow__text min-w-0">
                <span className="rk-flow__title">{step.title}</span>
                <span className="rk-flow__sub">{step.sub}</span>
              </span>
            </a>
          </li>
        ))}
        </ol>
      </div>
    </nav>
  );
}
