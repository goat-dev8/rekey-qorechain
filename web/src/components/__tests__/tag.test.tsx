import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tag } from '../../components/bits';
import snapshot from '../../data/snapshot.json';

describe('Tag rendering', () => {
  it.each(['LIVE', 'RECORDED', 'ILLUSTRATION', 'SNAPSHOT'] as const)(
    'renders the %s tag with its test id',
    (kind) => {
      render(<Tag kind={kind} />);
      expect(screen.getByTestId(`tag-${kind.toLowerCase()}`)).toBeTruthy();
    },
  );
  it('LIVE shows a pulsing dot, SNAPSHOT shows its long label', () => {
    const { container, rerender } = render(<Tag kind="LIVE" />);
    expect(container.querySelector('.rk-dot')).toBeTruthy();
    rerender(<Tag kind="SNAPSHOT" />);
    expect(screen.getByText('Recorded snapshot')).toBeTruthy();
  });
});

describe('committed snapshot fallback', () => {
  const snap = snapshot as unknown as Record<string, unknown>;
  it('never carries a zero/NaN placeholder count', () => {
    const sample = snap.sample as { legacy: number; total: number };
    expect(sample.legacy).toBe(17);
    expect(sample.total).toBe(190);
    expect(Number.isFinite(sample.legacy) && sample.legacy > 0).toBe(true);
  });
  it('records the rotation tx with hash, height and gas', () => {
    const rot = snap.rotation as { txHash: string; height: number; gasUsed: number; code?: number };
    expect(rot.txHash).toBe('322794CE83E9F42CEFD0D1C5E813B0D841FB18B7DA7B88996B2B68CFDA52492D');
    expect(rot.height).toBe(10940416);
    expect(rot.gasUsed).toBe(437189);
  });
  it('records the sample account as proven with a 2,592-byte key', () => {
    const acct = snap.sampleAccount as { possessionProven: boolean; pubkeyLength: number; hex: string };
    expect(acct.possessionProven).toBe(true);
    expect(acct.pubkeyLength).toBe(2592);
    expect(acct.hex).toBe('0x4fd1348f5156eb49bd5d4511765317677e3795cc');
  });
  it('marks the registry as deployed with the live counter', () => {
    const reg = snap.registry as { deployed: boolean; upgradeCount: unknown; address: unknown };
    expect(reg.deployed).toBe(true);
    expect(reg.upgradeCount).toBe(1);
    expect(reg.address).toBe('0x0501e1b9c7c28525f759ce6568bdbf1d42ba3345');
  });
  it('marks PopGate as deployed', () => {
    const gate = snap.popGate as { deployed: boolean; address: unknown };
    expect(gate.deployed).toBe(true);
    expect(gate.address).toBe('0x19632c1e3da259e19f049ed6a5090f40d7f4e797');
  });
});
