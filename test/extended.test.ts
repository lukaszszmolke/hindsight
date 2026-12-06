import { describe, expect, it } from 'vitest';
import type { Analysis } from '../src/model/analysis';
import type { BenchmarkData } from '../src/sources/load';
import { extendedRows } from '../src/ui/extended';

const analysis = (today: string, firstEver: string | null, indexes: Analysis['indexes']) =>
  ({ today, firstEver, indexes, rows: [] }) as Pick<Analysis, 'today' | 'firstEver' | 'rows' | 'indexes'>;

const benchmark = (def: BenchmarkData['def'], extra: Partial<BenchmarkData> = {}): BenchmarkData => ({
  def, points: null, currency: 'USD', firstDay: null, error: null, staleHours: null, ...extra,
});

const value = (rows: Record<string, number | string | null>[], day: string, key: string): number | null =>
  rows.find((row) => row.date === day)?.[key] as number | null ?? null;

describe('extended growth rows', () => {
  it('rebases assets and the real portfolio at their own first day and keeps cash flat', () => {
    const benchmarks = [
      benchmark({ name: 'Asset', ticker: 'A', kind: 'asset' }, { points: [['2024-01-01', 10], ['2024-01-02', 11], ['2024-01-03', 12]] }),
      benchmark({ name: 'Cash', ticker: '', kind: 'cash' }),
    ];
    const result = extendedRows(analysis('2024-01-03', '2024-01-02', { actual: [['2024-01-02', 1], ['2024-01-03', 1.2]] }), benchmarks, { from: null, to: null });
    expect(result.from).toBe('2024-01-01');
    expect(value(result.rows, '2024-01-01', 'b:asset:A:Asset')).toBe(100);
    expect(value(result.rows, '2024-01-02', 'b:asset:A:Asset')).toBeCloseTo(110);
    expect(value(result.rows, '2024-01-01', 'actual')).toBeNull();
    expect(value(result.rows, '2024-01-02', 'actual')).toBe(100);
    expect(value(result.rows, '2024-01-03', 'actual')).toBeCloseTo(120);
    expect(result.rows.every((row) => row['b:cash::Cash'] === 100)).toBe(true);
  });

  it('uses the existing mix simulator for a flow-free mix path', () => {
    const def = { name: 'Balanced', ticker: 'mix:test', kind: 'mix' as const, rebalance: 'none' as const,
      components: [{ name: 'A', ticker: 'A', weight: 50 }, { name: 'B', ticker: 'B', weight: 50 }] };
    const result = extendedRows(analysis('2024-01-03', '2024-01-01', {}), [benchmark(def, {
      components: [
        { weight: 50, points: [['2024-01-01', 10], ['2024-01-02', 11], ['2024-01-03', 12]] },
        { weight: 50, points: [['2024-01-01', 20], ['2024-01-02', 20], ['2024-01-03', 20]] },
      ],
    })], { from: null, to: null });
    const key = 'b:mix:mix:test:Balanced';
    expect(value(result.rows, '2024-01-01', key)).toBe(100);
    expect(value(result.rows, '2024-01-02', key)).toBe(105);
    expect(value(result.rows, '2024-01-03', key)).toBeCloseTo(110);
  });

  it('simulates a strategy with its warm-up history and starts at 100', () => {
    const strategy = {
      candidates: [
        { ticker: 'A', role: 'candidate' as const, points: [['2022-12-31', 10], ['2023-01-31', 11], ['2023-02-28', 12], ['2023-03-31', 13]] as [string, number][] },
        { ticker: 'B', role: 'candidate' as const, points: [['2022-12-31', 10], ['2023-01-31', 10], ['2023-02-28', 10], ['2023-03-31', 10]] as [string, number][] },
      ],
      lookbackMonths: 1, top: 1, cadence: 'monthly' as const,
    };
    const result = extendedRows(analysis('2023-03-31', null, {}), [benchmark({ name: 'Rotation', ticker: 'strategy:test', kind: 'strategy', strategy: {
      candidates: [{ name: 'A', ticker: 'A' }, { name: 'B', ticker: 'B' }], lookbackMonths: 1, top: 1, cadence: 'monthly',
    } }, { strategy })], { from: null, to: null });
    const key = 'b:strategy:strategy:test:Rotation';
    expect(value(result.rows, '2022-12-31', key)).toBe(100);
    expect(value(result.rows, '2023-03-31', key)).toBeGreaterThan(100);
    expect(result.unavailable[key]).toBeUndefined();
  });

  it('marks a missing real time-weighted index unavailable instead of drawing a false line', () => {
    const result = extendedRows(analysis('2024-01-02', '2024-01-01', { actual: null }), [], { from: null, to: null });
    expect(result.unavailable.actual).toBe('index_unavailable');
    expect(result.rows.every((row) => row.actual === null)).toBe(true);
  });
});
