import { PriceError } from '../core/series';
import { mixPath, simulateMix } from '../core/mix';
import { sampleDays, simulateSingle } from '../core/simulate';
import { isError, type Variant } from '../core/types';
import { benchKeys, variantForBenchmark, type Analysis } from '../model/analysis';
import type { BenchmarkData } from '../sources/load';

export interface ExtendedRows {
  rows: Record<string, number | string | null>[];
  /** Growth-view range after intersecting the selected range with loaded history. */
  from: string;
  to: string;
  /** Error codes for lines that have no valid growth path. */
  unavailable: Record<string, string>;
}

type GrowthAnalysis = Pick<Analysis, 'today' | 'firstEver' | 'rows' | 'indexes'>;

const firstPrice = (points: Variant['points']): string | null => points.find(([, value]) => value !== null && value > 0)?.[0] ?? null;

function lineStart(variant: Variant): string | null {
  if (variant.kind === 'cash') return null;
  if (variant.kind === 'asset') return firstPrice(variant.points);
  const points = variant.kind === 'strategy'
    ? [
        ...variant.strategy!.candidates.map((candidate) => candidate.points),
        ...(variant.strategy!.filter ? [variant.strategy!.filter.test, variant.strategy!.filter.hurdle] : []),
        ...(variant.strategy!.defensive ? [variant.strategy!.defensive.points] : []),
      ]
    : (variant.components ?? []).map((component) => component.points);
  return points.map(firstPrice).filter((day): day is string => day !== null).sort()[0] ?? null;
}

function loadedStart(benchmarks: BenchmarkData[], analysis: GrowthAnalysis): string {
  const days = benchmarks.flatMap((benchmark) => {
    const strategy = benchmark.strategy;
    const parts = [
      ...(strategy?.candidates ?? []),
      ...(strategy?.filter ? [{ points: strategy.filter.test }, { points: strategy.filter.hurdle }] : []),
      ...(strategy?.defensive ? [strategy.defensive] : []),
    ];
    return [
      ...(benchmark.points ?? []).map(([day, value]) => value !== null && value > 0 ? day : null),
      ...(benchmark.components ?? []).flatMap((part) => part.points.map(([day, value]) => value !== null && value > 0 ? day : null)),
      ...parts.flatMap((part) => part.points.map(([day, value]) => value !== null && value > 0 ? day : null)),
    ].filter((day): day is string => day !== null);
  });
  const actual = analysis.indexes.actual?.[0]?.[0];
  if (actual) days.push(actual);
  if (analysis.firstEver) days.push(analysis.firstEver);
  return days.sort()[0] ?? analysis.today;
}

/** Flow-free growth-of-100 paths. Values are based on each line's first loaded day, never the visible window. */
export function extendedRows(
  analysis: GrowthAnalysis,
  benchmarks: BenchmarkData[],
  selected: { from: string | null; to: string | null },
): ExtendedRows {
  const today = analysis.today;
  const historyStart = loadedStart(benchmarks, analysis);
  const from = selected.from && selected.from > historyStart ? selected.from : historyStart;
  const to = selected.to && selected.to < today ? selected.to : today;
  const keys = benchKeys(benchmarks.map((benchmark) => benchmark.def));
  const values = new Map<string, Map<string, number>>();
  const unavailable: Record<string, string> = {};
  const cash = new Set<string>();

  const add = (key: string, path: { date: string; value: number }[]): void => {
    const base = path[0]?.value;
    if (base === undefined || !Number.isFinite(base) || base <= 0) {
      unavailable[key] = 'prices_missing';
      return;
    }
    const growth = new Map<string, number>();
    for (const point of path) if (point.date <= today) growth.set(point.date, (point.value / base) * 100);
    values.set(key, growth);
  };

  const actual = analysis.indexes.actual;
  if (actual?.length) {
    const base = actual[0][1];
    if (base > 0 && Number.isFinite(base)) values.set('actual', new Map(actual.map(([day, value]) => [day, (value / base) * 100])));
    else unavailable.actual = 'index_unavailable';
  } else unavailable.actual = 'index_unavailable';

  benchmarks.forEach((benchmark, index) => {
    const key = keys[index];
    const variant = variantForBenchmark(benchmark, today);
    if (!variant) {
      const row = analysis.rows.find((candidate) => candidate.key === key);
      unavailable[key] = row && isError(row.result) ? row.result.error : benchmark.error ?? 'prices_unavailable';
      return;
    }
    if (variant.kind === 'cash') {
      cash.add(key);
      return;
    }
    const start = lineStart(variant);
    if (!start) {
      unavailable[key] = 'no_prices';
      return;
    }
    const days = sampleDays(start, today);
    try {
      const path = variant.kind === 'asset'
        ? simulateSingle([{ date: start, amount: 1 }], variant, today, days).path
        : (() => {
            const result = simulateMix([{ date: start, amount: 1 }], variant, today);
            return mixPath(variant, result.history, days);
          })();
      add(key, path);
    } catch (error) {
      unavailable[key] = error instanceof PriceError ? error.code : 'prices_unavailable';
    }
  });

  const dates = sampleDays(historyStart, today);
  return {
    from,
    to,
    unavailable,
    rows: dates.map((date) => {
      const row: Record<string, number | string | null> = { date };
      row.actual = values.get('actual')?.get(date) ?? null;
      for (const key of keys) row[key] = cash.has(key) ? 100 : values.get(key)?.get(date) ?? null;
      return row;
    }),
  };
}
