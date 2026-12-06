import { MAX_PRICE_GAP_DAYS } from './gap';
import { daysBetween } from './dates';
import type { PricePoint, StrategySeries } from './types';

export interface RotationCandidate {
  ticker: string;
  points: PricePoint[];
}

export interface RotationHolding {
  ticker: string;
  weight: number;
}

export interface RotationFilter {
  test: RotationCandidate;
  hurdle: RotationCandidate;
  defensive: RotationCandidate;
}

export interface RotationSignalEvent {
  day: string;
  target: RotationHolding[];
}

/** Calendar date N months before the signal date, clamping month-end dates (e.g. Mar 31 -> Feb 28). */
export function lookbackDate(day: string, months: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDate = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${String(first.getUTCFullYear()).padStart(4, '0')}-${String(first.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(date, lastDate)).padStart(2, '0')}`;
}

function priceOnOrBefore(points: PricePoint[], day: string): { day: string; value: number } | null {
  let best: { day: string; value: number } | null = null;
  for (const [date, value] of points) {
    if (date > day) continue;
    if (value === null || !Number.isFinite(value) || value <= 0) continue;
    if (!best || date > best.day) best = { day: date, value };
  }
  if (!best || daysBetween(best.day, day) > MAX_PRICE_GAP_DAYS) return null;
  return best;
}

/** Total return over a full calendar lookback; null means the series lacks usable prices for the full period. */
export function lookbackReturn(points: PricePoint[], day: string, months: number): number | null {
  if (!Number.isSafeInteger(months) || months < 1) return null;
  const startDay = lookbackDate(day, months);
  const start = priceOnOrBefore(points, startDay);
  const end = priceOnOrBefore(points, day);
  if (!start || !end || start.day > startDay) return null;
  // Ensure the series itself spans the complete requested interval, rather than treating the first observed quote
  // inside the lookback window as a valid starting price.
  const first = points.reduce<string | null>((min, [date, value]) => value !== null && Number.isFinite(value) && value > 0 && (min === null || date < min) ? date : min, null);
  if (!first || first > startDay) return null;
  return end.value / start.value - 1;
}

/** Highest-return candidates in source order for equal signals; selected holdings have equal weights. */
export function selectTop(
  candidates: RotationCandidate[],
  day: string,
  lookbackMonths: number,
  top: number,
): RotationHolding[] {
  const ranked = candidates
    .map((candidate, order) => ({ ticker: candidate.ticker, order, value: lookbackReturn(candidate.points, day, lookbackMonths) }))
    .filter((candidate): candidate is { ticker: string; order: number; value: number } => candidate.value !== null)
    .sort((a, b) => b.value - a.value || a.order - b.order)
    .slice(0, Math.max(0, top));
  const weight = ranked.length > 0 ? 1 / ranked.length : 0;
  return ranked.map(({ ticker }) => ({ ticker, weight }));
}

/** Apply the absolute-momentum filter before relative selection. Missing full filter history yields no signal. */
export function rotationTarget(
  candidates: RotationCandidate[],
  day: string,
  lookbackMonths: number,
  top: number,
  filter?: RotationFilter,
): RotationHolding[] | null {
  if (filter) {
    const test = lookbackReturn(filter.test.points, day, lookbackMonths);
    const hurdle = lookbackReturn(filter.hurdle.points, day, lookbackMonths);
    if (test === null || hurdle === null) return null;
    if (test <= hurdle) return [{ ticker: filter.defensive.ticker, weight: 1 }];
  }
  return selectTop(candidates, day, lookbackMonths, top);
}

function periodKey(day: string, cadence: StrategySeries['cadence']): string {
  if (cadence === 'monthly') return day.slice(0, 7);
  const month = Number(day.slice(5, 7));
  return `${day.slice(0, 4)}-Q${Math.floor((month - 1) / 3) + 1}`;
}

function exactPrice(points: PricePoint[], day: string): boolean {
  return points.some(([date, value]) => date === day && value !== null && Number.isFinite(value) && value > 0);
}

/** Last common trading day of each cadence period, evaluated only from prices dated on or before that day. */
export function rotationSignals(strategy: StrategySeries): RotationSignalEvent[] {
  const candidates = strategy.candidates.map(({ ticker, points }) => ({ ticker, points }));
  const required = [...strategy.candidates.map((c) => c.points)];
  if (strategy.filter && !required.includes(strategy.filter.hurdle)) required.push(strategy.filter.hurdle);
  const allDays = [...new Set(required.flatMap((points) => points.map(([day, value]) => value === null ? null : day).filter((day): day is string => day !== null)))].sort();
  const periodEnds = new Map<string, string>();

  for (const day of allDays) {
    const common = required.every((points) => {
      const first = points.reduce<string | null>((min, [date, value]) => value !== null && Number.isFinite(value) && value > 0 && (min === null || date < min) ? date : min, null);
      return first === null || first > day || exactPrice(points, day);
    });
    if (common) periodEnds.set(periodKey(day, strategy.cadence), day);
  }

  const filter: RotationFilter | undefined = strategy.filter && strategy.defensive
    ? {
        test: { ticker: strategy.filter.testTicker, points: strategy.filter.test },
        hurdle: { ticker: strategy.filter.hurdleTicker, points: strategy.filter.hurdle },
        defensive: { ticker: strategy.defensive.ticker, points: strategy.defensive.points },
      }
    : undefined;
  const events: RotationSignalEvent[] = [];
  for (const day of periodEnds.values()) {
    const target = rotationTarget(candidates, day, strategy.lookbackMonths, strategy.top, filter);
    if (target && target.length > 0) events.push({ day, target });
  }
  return events;
}
