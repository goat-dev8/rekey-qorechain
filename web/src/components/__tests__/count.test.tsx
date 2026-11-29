import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Count } from '../../components/bits';

describe('Count renders the final value on first paint', () => {
  it('shows 2,592 immediately, not 0 counting up', () => {
    render(<Count to={2592} />);
    expect(screen.getByText('2,592')).toBeTruthy();
  });
  it('shows the sample as 17 of 190 immediately', () => {
    render(<span><Count to={17} /> of <Count to={190} /></span>);
    expect(screen.getByText('17')).toBeTruthy();
    expect(screen.getByText('190')).toBeTruthy();
  });
});
