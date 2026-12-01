import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { computeFlowSteps, FlowStepper } from '../flow';
import { TxChip } from '../ProofBand';

describe('computeFlowSteps', () => {
  it('fresh visitor: paste is current, read and rotate are next, proof is done', () => {
    const steps = computeFlowSteps({ checked: false, reading: false, proven: null, hasStatus: false, registered: null });
    expect(steps.map((s) => s.state)).toEqual(['current', 'next', 'next', 'done']);
    expect(steps[0].href).toBe('#check-key');
    expect(steps[2].href).toBe('#rotate');
    expect(steps[3].href).toBe('#proof');
    expect(steps[3].sub).toContain('322794CE');
  });

  it('checking: read is current while the chain read is in flight', () => {
    const steps = computeFlowSteps({ checked: true, reading: true, proven: null, hasStatus: false, registered: null });
    expect(steps.map((s) => s.state)).toEqual(['done', 'current', 'next', 'done']);
  });

  it('proven key: rotate is done, record is the named next action', () => {
    const steps = computeFlowSteps({ checked: true, reading: false, proven: true, hasStatus: true, registered: true });
    expect(steps.map((s) => s.state)).toEqual(['done', 'done', 'done', 'done']);
    expect(steps[2].sub).toContain('record it in the check tab');
  });

  it('legacy key: rotate is current', () => {
    const steps = computeFlowSteps({ checked: true, reading: false, proven: false, hasStatus: true, registered: true });
    expect(steps.map((s) => s.state)).toEqual(['done', 'done', 'current', 'done']);
    expect(steps[1].sub).toContain('Legacy key');
    expect(steps[2].sub).toContain('rotate in QoreX');
  });
});

describe('FlowStepper', () => {
  it('announces the current step and links each step to its section', () => {
    const steps = computeFlowSteps({ checked: true, reading: false, proven: false, hasStatus: true, registered: true });
    const { container } = render(<FlowStepper steps={steps} />);
    expect(container.textContent).toContain('Step 3 of 4 — Rotate & record if legacy. 3 of 4 done.');
    expect(screen.getByTestId('flow-step-rotate').getAttribute('href')).toBe('#rotate');
    expect(screen.getByTestId('flow-step-rotate').getAttribute('aria-current')).toBe('step');
    expect(screen.getByTestId('flow-step-proof').getAttribute('href')).toBe('#proof');
  });

  it('fresh visitor: the key sits unturned and the line is unfilled', () => {
    const steps = computeFlowSteps({ checked: false, reading: false, proven: null, hasStatus: false, registered: null });
    const { container } = render(<FlowStepper steps={steps} />);
    const key = container.querySelector('.rk-flow__key');
    expect(key?.getAttribute('style')).toContain('rotate(0deg)');
    expect(container.querySelector('.rk-flow__fill')?.getAttribute('style')).toContain('width: 0%');
  });

  it('proven key: the key has turned 90° and the line is full', () => {
    const steps = computeFlowSteps({ checked: true, reading: false, proven: true, hasStatus: true, registered: true });
    const { container } = render(<FlowStepper steps={steps} />);
    const key = container.querySelector('.rk-flow__key');
    expect(key?.getAttribute('style')).toContain('rotate(90deg)');
    expect(container.querySelector('.rk-flow__fill')?.getAttribute('style')).toContain('width: 100%');
  });
});

describe('TxChip', () => {
  it('shows the short hash, height and status, and links to the explorer', () => {
    const { container } = render(
      <TxChip
        label="Rotation — the key turned"
        hash="322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D"
        height={10940416}
        status="code 0"
        testid="rotation"
      />,
    );
    expect(container.textContent).toContain('322794CE…');
    expect(container.textContent).toContain('height 10,940,416');
    expect(container.textContent).toContain('code 0');
    expect(container.textContent).toContain('Rotation — the key turned');
    const link = container.querySelector('a');
    expect(link?.getAttribute('href')).toBe(
      'https://explore.qore.network/tx/322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D',
    );
    expect(screen.getByTestId('tx-copy-rotation').textContent).toBe('Copy hash');
  });
});
