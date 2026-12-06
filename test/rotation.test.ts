import { describe, expect, it } from 'vitest';
import { lookbackDate, lookbackReturn, rotationSignals, rotationTarget, selectTop, type RotationCandidate } from '../src/core/rotation';

const series = (ticker: string, start: number, end: number): RotationCandidate => ({
  ticker,
  points: [
    ['2024-12-31', 10],
    ['2025-01-31', start],
    ['2025-02-28', end],
  ],
});

describe('rotation selection', () => {
  it('measures a full lookback total return and supports a 100% winner', () => {
    expect(lookbackDate('2025-03-31', 1)).toBe('2025-02-28');
    expect(lookbackReturn(series('WIN', 20, 30).points, '2025-01-31', 1)).toBe(1);
    expect(selectTop([series('A', 20, 30), series('B', 15, 20)], '2025-01-31', 1, 1)).toEqual([{ ticker: 'A', weight: 1 }]);
  });

  it('breaks equal-return ties by candidate order', () => {
    const tied = [series('FIRST', 15, 17), series('SECOND', 15, 17)];
    expect(selectTop(tied, '2025-01-31', 1, 1)).toEqual([{ ticker: 'FIRST', weight: 1 }]);
  });

  it('excludes a candidate without a full lookback', () => {
    const young: RotationCandidate = { ticker: 'YOUNG', points: [['2025-01-02', 10], ['2025-01-31', 20]] };
    expect(lookbackReturn(young.points, '2025-01-31', 1)).toBeNull();
    expect(selectTop([young, series('MATURE', 12, 15)], '2025-01-31', 1, 1)).toEqual([{ ticker: 'MATURE', weight: 1 }]);
  });

  it('applies the absolute filter and holds defensive when the test does not exceed the hurdle', () => {
    const candidates = [series('TEST', 15, 15), series('OTHER', 12, 15)];
    const test = series('TEST', 15, 15);
    const hurdle = series('HURDLE', 15, 12);
    const defensive = series('DEF', 10, 10);
    expect(rotationTarget(candidates, '2025-01-31', 1, 1, { test, hurdle, defensive })).toEqual([
      { ticker: 'DEF', weight: 1 },
    ]);
  });

  it('uses relative selection when the filter passes', () => {
    const candidates = [series('WINNER', 20, 25), series('OTHER', 15, 17)];
    const test = series('TEST', 20, 25);
    const hurdle = series('HURDLE', 10, 12);
    const defensive = series('DEF', 10, 10);
    expect(rotationTarget(candidates, '2025-01-31', 1, 1, { test, hurdle, defensive })).toEqual([
      { ticker: 'WINNER', weight: 1 },
    ]);
  });

  it('signals on the last common trading day of monthly periods and ignores later prices', () => {
    const result = rotationSignals({
      candidates: [
        { ticker: 'A', role: 'candidate', points: [['2024-12-31', 10], ['2025-01-28', 12], ['2025-01-31', 20], ['2025-02-28', 25], ['2025-03-31', 30], ['2025-04-01', 1]] },
        { ticker: 'B', role: 'candidate', points: [['2024-12-31', 10], ['2025-01-28', 11], ['2025-01-31', 15], ['2025-02-28', 15], ['2025-03-31', 20], ['2025-04-01', 1000]] },
      ],
      lookbackMonths: 1,
      top: 1,
      cadence: 'monthly',
    });
    expect(result.map((event) => event.day)).toEqual(['2025-01-31', '2025-02-28', '2025-03-31', '2025-04-01']);
    expect(result[0].target).toEqual([{ ticker: 'A', weight: 1 }]);
  });

  it('emits one event at the last common trading day of each quarter', () => {
    const pointsA = [['2024-12-31', 10], ['2025-01-31', 12], ['2025-02-28', 14], ['2025-03-31', 20]] as [string, number][];
    const pointsB = [['2024-12-31', 10], ['2025-01-31', 11], ['2025-02-28', 12], ['2025-03-31', 15]] as [string, number][];
    const result = rotationSignals({
      candidates: [
        { ticker: 'A', role: 'candidate', points: pointsA },
        { ticker: 'B', role: 'candidate', points: pointsB },
      ],
      lookbackMonths: 1,
      top: 1,
      cadence: 'quarterly',
    });
    expect(result.map((event) => event.day)).toEqual(['2025-03-31']);
    expect(result[0].target).toEqual([{ ticker: 'A', weight: 1 }]);
  });
});
