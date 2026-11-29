import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { APP_TABS, AppTabs, tabIdFromHash } from '../Tabs';

describe('tabIdFromHash', () => {
  it('maps each tab hash to its tab', () => {
    expect(tabIdFromHash('#overview')).toBe('overview');
    expect(tabIdFromHash('#check-key')).toBe('check-key');
    expect(tabIdFromHash('#rotate')).toBe('rotate');
    expect(tabIdFromHash('#proof')).toBe('proof');
    expect(tabIdFromHash('#questions')).toBe('questions');
  });

  it('keeps old anchors working', () => {
    expect(tabIdFromHash('#check')).toBe('check-key');
    expect(tabIdFromHash('#proof-band')).toBe('proof');
  });

  it('leaves the tab alone for the skip link, empty and unknown hashes', () => {
    expect(tabIdFromHash('#top')).toBeNull();
    expect(tabIdFromHash('')).toBeNull();
    expect(tabIdFromHash('#nope')).toBeNull();
  });

  it('there are five tabs at most', () => {
    expect(APP_TABS.length).toBeLessThanOrEqual(5);
    expect(APP_TABS.map((t) => t.id)).toEqual(['overview', 'check-key', 'rotate', 'proof', 'questions']);
  });
});

describe('AppTabs', () => {
  it('marks only the active tab selected, with roving tabindex', () => {
    render(<AppTabs active="rotate" onSelect={() => {}} />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(5);
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true', 'false', 'false']);
    expect(tabs.map((t) => t.getAttribute('tabindex'))).toEqual(['-1', '-1', '0', '-1', '-1']);
    expect(screen.getByRole('tab', { name: 'Rotate' }).getAttribute('aria-controls')).toBe('rotate');
  });

  it('clicking a tab selects it', () => {
    const onSelect = vi.fn();
    render(<AppTabs active="overview" onSelect={onSelect} />);
    screen.getByRole('tab', { name: 'Proof' }).click();
    expect(onSelect).toHaveBeenCalledWith('proof');
  });

  it('ArrowRight moves to the next tab and wraps, ArrowLeft goes back', () => {
    const onSelect = vi.fn();
    render(<AppTabs active="proof" onSelect={onSelect} />);
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenCalledWith('questions');
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'ArrowLeft' });
    expect(onSelect).toHaveBeenCalledWith('rotate');
  });

  it('Home and End jump to the first and last tab', () => {
    const onSelect = vi.fn();
    render(<AppTabs active="rotate" onSelect={onSelect} />);
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'End' });
    expect(onSelect).toHaveBeenCalledWith('questions');
    fireEvent.keyDown(screen.getByRole('tablist'), { key: 'Home' });
    expect(onSelect).toHaveBeenCalledWith('overview');
  });
});
