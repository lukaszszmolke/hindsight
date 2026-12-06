import { bisectLeft, bisectRight, type Series } from './series';
import type { Drawdown, Fixture, Flow } from './types';
import { daysBetween } from './dates';

/** Wealthfolio's: a smaller day base pauses the time-weighted index. */
export const MIN_RETURN_BASE = 1;
const PEAK_TOL = 1e-12;
export const NO_DRAWDOWN: Drawdown = { max: 0, peak: null, trough: null, duration: null, recovery: null };

/** A level of a time-weighted index (1 = start). */
export type IndexPoint = [string, number];

export interface DrawdownEpisode {
  depth: number;
  peak: string;
  trough: string;
  recovery: string | null;
}

const DAYS_PER_YEAR = 365.25;
const TRADING_DAYS_PER_YEAR = 252;
const ZERO_VOLATILITY_TOL = 1e-12;

/** [index of the price the simulation first invests at, day of that investment] (see `simulateSingle`). The first
 * deposit counts: a withdrawal before it buys nothing. */
export function entryIndex(series: Series, flows: Flow[], openingDay?: string): [number, string] {
  const day = flows.find((f) => f.amount > 0)?.date ?? series.d[0];
  if (day < series.d[0]) return [0, series.d[0]];
  if (day === openingDay && series.onOrBeforeWithin(day) !== null) return [bisectRight(series.d, day) - 1, day];
  const i = Math.min(bisectLeft(series.d, day), series.d.length - 1);
  return [i, series.d[i] > day ? series.d[i] : day];
}

/** An asset's time-weighted index: its price relative to the entry price, from the day of the first investment (a
 * weekend opening keeps Friday's price as base) over every later price day up to `today`. */
export function assetIndex(series: Series, flows: Flow[], today: string, openingDay?: string): IndexPoint[] {
  const [i, day] = entryIndex(series, flows, openingDay);
  const base = series.p[i];
  const out: IndexPoint[] = [[day, 1]];
  for (let j = i + 1; j < series.d.length && series.d[j] <= today; j++) out.push([series.d[j], series.p[j] / base]);
  return out;
}

/** The real portfolio's time-weighted index, or null (see reference/oracle.py). */
export function actualIndex(fx: Fixture): IndexPoint[] | null {
  const actual = fx.actual;
  if (!actual?.daily) return null;
  const today = fx.today;
  const start = fx.start;
  const lo = start?.date;
  const raw = fx.flows.filter((f) => f.date <= today && (lo === undefined || f.date > lo));
  if (raw.length === 0 && !start) return null;
  const first = start ? start.date : raw.reduce((m, f) => (f.date < m ? f.date : m), raw[0].date);
  const daily = [...actual.daily].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const points: [string, number][] = start ? [[first, start.value]] : [];
  for (const [d, v] of daily) if ((start ? first < d : first <= d) && d < today) points.push([d, v]);
  points.push([today, actual.value]);
  const inflow = new Map<string, number>();
  const outflow = new Map<string, number>();
  for (const f of raw) {
    const book = f.amount > 0 ? inflow : outflow;
    book.set(f.date, (book.get(f.date) ?? 0) + Math.abs(f.amount));
  }
  const covered = new Set(points.map(([d]) => d));
  if ([...inflow.keys(), ...outflow.keys()].some((d) => !covered.has(d))) return null;
  const index: IndexPoint[] = [];
  let factor = 1;
  let started = false;
  for (let k = 1; k < points.length; k++) {
    const [d0, v0] = points[k - 1];
    const [d1, v1] = points[k];
    const fin = inflow.get(d1) ?? 0;
    const fout = outflow.get(d1) ?? 0;
    if (!started) {
      if (v0 <= 0) continue;
      started = true;
      index.push([d0, 1]);
    }
    if (v0 < 0 || v1 < 0) return null;
    const base = v0 + fin;
    if (base < 0) return null;
    if (base >= MIN_RETURN_BASE) factor *= 1 + (v1 + fout - v0 - fin) / base;
    index.push([d1, factor]);
  }
  return started ? index : null;
}

/** Maximum drawdown on an index (see reference/oracle.py); null without an index. */
export function drawdown(index: IndexPoint[] | null): Drawdown | null {
  if (!index || index.length === 0) return null;
  let peak = index[0][1];
  let peakDay = index[0][0];
  let worst = 0;
  let atPeak: string | null = null;
  let trough: string | null = null;
  let atPeakLevel = 0;
  let recovery: string | null = null;
  for (const [day, level] of index) {
    if (trough !== null && recovery === null && day > trough && level >= atPeakLevel * (1 - PEAK_TOL)) recovery = day;
    if (level >= peak * (1 - PEAK_TOL)) {
      peak = Math.max(peak, level);
      peakDay = day;
      continue;
    }
    const dd = level / peak - 1;
    if (dd < worst) {
      worst = dd;
      atPeak = peakDay;
      atPeakLevel = peak;
      trough = day;
      recovery = null;
    }
  }
  if (trough === null) return { ...NO_DRAWDOWN };
  const endDay = recovery ?? index[index.length - 1][0];
  const duration = Math.round((Date.parse(`${endDay}T00:00:00Z`) - Date.parse(`${atPeak}T00:00:00Z`)) / 86_400_000);
  return { max: worst, peak: atPeak, trough, duration, recovery };
}

/** The deepest non-overlapping drawdown episodes on an index, deepest first. */
export function topDrawdowns(index: IndexPoint[] | null, limit = 5): DrawdownEpisode[] {
  if (!index || index.length === 0 || limit <= 0) return [];
  const episodes: DrawdownEpisode[] = [];
  let peak = index[0][1];
  let peakDay = index[0][0];
  let troughLevel = peak;
  let troughDay = peakDay;
  let inDrawdown = false;

  for (const [day, level] of index) {
    if (!inDrawdown) {
      if (level >= peak * (1 - PEAK_TOL)) {
        peak = Math.max(peak, level);
        peakDay = day;
        continue;
      }
      inDrawdown = true;
      troughLevel = level;
      troughDay = day;
      continue;
    }

    if (level < troughLevel) {
      troughLevel = level;
      troughDay = day;
    }
    if (level >= peak * (1 - PEAK_TOL)) {
      episodes.push({ depth: troughLevel / peak - 1, peak: peakDay, trough: troughDay, recovery: day });
      inDrawdown = false;
      peak = Math.max(peak, level);
      peakDay = day;
    }
  }

  if (inDrawdown) episodes.push({ depth: troughLevel / peak - 1, peak: peakDay, trough: troughDay, recovery: null });
  return episodes.sort((a, b) => a.depth - b.depth).slice(0, Math.floor(limit));
}

/** Compound annual growth rate of an index using a 365.25-day year. */
export function annualizedReturn(index: IndexPoint[] | null): number | null {
  if (!index || index.length < 2) return null;
  const [firstDay, firstLevel] = index[0];
  const [lastDay, lastLevel] = index[index.length - 1];
  const days = daysBetween(firstDay, lastDay);
  if (days <= 0 || firstLevel <= 0 || lastLevel <= 0) return null;
  const result = Math.pow(lastLevel / firstLevel, DAYS_PER_YEAR / days) - 1;
  return Number.isFinite(result) ? result : null;
}

/** Population standard deviation of consecutive simple returns, annualized by √252. Numerical noise ≤ 1e-12 is zero. */
export function volatility(index: IndexPoint[] | null): number | null {
  if (!index || index.length < 2) return null;
  const returns: number[] = [];
  for (let i = 1; i < index.length; i++) {
    const previous = index[i - 1][1];
    if (previous <= 0) return null;
    const value = index[i][1] / previous - 1;
    if (!Number.isFinite(value)) return null;
    returns.push(value);
  }
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / returns.length;
  const annualized = Math.sqrt(variance * TRADING_DAYS_PER_YEAR);
  return annualized <= ZERO_VOLATILITY_TOL ? 0 : annualized;
}

/** Sharpe ratio with a zero risk-free rate. */
export function sharpe(cagr: number | null, annualVolatility: number | null): number | null {
  if (cagr === null || annualVolatility === null || annualVolatility === 0) return null;
  const value = cagr / annualVolatility;
  return Number.isFinite(value) ? value : null;
}
