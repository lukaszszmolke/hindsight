import { describe, expect, it } from 'vitest';
import { drawdownState } from '../src/model/drawdownText';

describe('drawdownState', () => {
  it('keeps recovery and duration for a recovered fall', () => {
    expect(drawdownState({ max: -0.2, peak: '2024-01-01', trough: '2024-01-02', duration: 3, recovery: '2024-01-04' })).toEqual({
      kind: 'fall', max: -0.2, peak: '2024-01-01', trough: '2024-01-02', duration: 3, recovery: '2024-01-04',
    });
  });

  it('keeps the window-end duration when unrecovered', () => {
    expect(drawdownState({ max: -0.2, peak: '2024-01-01', trough: '2024-01-02', duration: 4, recovery: null })).toMatchObject({
      kind: 'fall', duration: 4, recovery: null,
    });
  });

  it('distinguishes no drawdown from an unavailable index', () => {
    expect(drawdownState({ max: 0, peak: null, trough: null, duration: null, recovery: null })).toEqual({ kind: 'none' });
    expect(drawdownState(null)).toEqual({ kind: 'unavailable' });
  });
});
