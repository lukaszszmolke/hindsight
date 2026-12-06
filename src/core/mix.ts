import { daysBetween, pad2 } from './dates';
import { MAX_PRICE_GAP_DAYS } from './gap';
import type { IndexPoint } from './drawdown';
import { bisectLeft, PriceError, Series } from './series';
import { DEFAULT_BAND, type Flow, type PathPoint, type Rebalance, type Shortfall, type Variant } from './types';
import { rotationSignals, type RotationHolding } from './rotation';

const EPS = 1e-9;

/** A mix's state after the events of a day (one entry per component). */
interface MixState {
  day: string;
  cash: number[];
  units: number[];
}

export interface MixResult {
  value: number;
  executed: Flow[];
  shortfalls: Shortfall[];
  uninvestedUntil: string | null;
  history: MixState[];
}

interface Part {
  series: Series | null;
  ticker?: string;
  weight: number;
}

/** Components with their weights normalised to sum 1. */
export function mixParts(variant: Variant): Part[] {
  if (variant.kind === 'strategy' && variant.strategy) {
    const assets = [...variant.strategy.candidates.map((c) => ({ ticker: c.ticker, points: c.points }))];
    if (variant.strategy.defensive && !assets.some((a) => a.ticker.toUpperCase() === variant.strategy!.defensive!.ticker.toUpperCase())) {
      assets.push({ ticker: variant.strategy.defensive.ticker, points: variant.strategy.defensive.points });
    }
    return [
      ...assets.map((asset) => ({ ticker: asset.ticker, series: new Series(asset.points), weight: 0 })),
      // When genuinely short history leaves no signal in force yet, preserve flows as cash and invest them at the
      // first valid signal. Normal warm-up data supplies a signal before the first in-window flow.
      { ticker: '__strategy_cash__', series: null, weight: 1 },
    ];
  }
  const comps = variant.components ?? [];
  const total = comps.reduce((s, c) => s + c.weight, 0);
  return comps.map((c) => ({ series: new Series(c.points), weight: c.weight / total }));
}

/** [price, price day] a component trades at on `day` (the single-asset rules). */
function mixPrice(series: Series | null, day: string, openingDay?: string): [number, string] {
  if (series === null) return [1, day];
  if (day === openingDay) {
    const p = series.onOrBeforeWithin(day);
    if (p !== null) return [p, day];
  }
  const p = series.tradePrice(day);
  const i = bisectLeft(series.d, day);
  return [p, i < series.d.length ? series.d[i] : day];
}

/** Calendar rules: months per period (periods start on the 1st of a month whose index, Jan = 0, is a multiple). */
const REBALANCE_MONTHS: Partial<Record<Rebalance, number>> = { monthly: 1, quarterly: 3, yearly: 12 };
/** A drift of exactly the band does not trade (shares are ratios of floats, so the comparison needs a tolerance). */
const BAND_TOL = 1e-9;

/** First days of the periods after the one containing `firstFlow`, up to `today`. */
export function periodStarts(firstFlow: string, today: string, months: number): string[] {
  const m = Number(firstFlow.slice(5, 7)) - 1;
  let k = Number(firstFlow.slice(0, 4)) * 12 + Math.floor(m / months) * months + months;
  const out: string[] = [];
  for (;;) {
    const start = `${Math.floor(k / 12)}-${pad2((k % 12) + 1)}-01`;
    if (start > today) return out;
    out.push(start);
    k += months;
  }
}

/** Days on which every component that has started (first price on or before the day) has a price of that very day.
 * Only these can rebalance: a deposit buys each component at its next price, so on any other day a purchase could
 * still be pending and its units would be revalued at an older price (see reference/oracle.py). */
function commonDays(parts: Part[], today: string): string[] {
  const days = parts.map((p) => new Set(p.series?.d ?? []));
  const all = new Set(parts.flatMap((p) => p.series?.d ?? []));
  return [...all].filter((d) => d <= today && parts.every((p, i) => p.series === null || p.series.d[0] > d || days[i].has(d))).sort();
}

/** Calendar rebalances: in each new period the first common day on or after its start, if a component had started
 * before the period. */
function rebalanceDays(parts: Part[], firstFlow: string, today: string, months: number): string[] {
  const common = commonDays(parts, today);
  const out: string[] = [];
  for (const start of periodStarts(firstFlow, today, months)) {
    let held = false;
    for (const { series: s } of parts) {
      if (s === null) continue;
      if (s.d[0] >= start) continue;
      held = true;
      const k = bisectLeft(s.d, start);
      if (k < s.d.length && daysBetween(start, s.d[k]) > MAX_PRICE_GAP_DAYS) throw new PriceError('prices_missing');
    }
    const k = bisectLeft(common, start);
    if (held && k < common.length && !out.includes(common[k])) out.push(common[k]);
  }
  return out;
}

/** Threshold rule: every common day after the first flow is a check. */
function checkDays(parts: Part[], firstFlow: string, today: string): string[] {
  return commonDays(parts, today).filter((d) => d > firstFlow);
}

/** Simulates a fixed mix over the (netted, sorted) flows; see reference/oracle.py. */
export function simulateMix(flows: Flow[], variant: Variant, today: string, openingDay?: string): MixResult {
  const parts = mixParts(variant);
  const n = parts.length;
  if (parts.some((p) => p.series !== null && p.series.d[0] > today)) throw new PriceError('no_prices');
  if (flows.length === 0) return { value: 0, executed: [], shortfalls: [], uninvestedUntil: null, history: [] };
  const firstFlow = flows[0].date;
  let cash = new Array<number>(n).fill(0);
  let units = new Array<number>(n).fill(0);
  let weights = parts.map((p) => p.weight);
  const started = parts.map((p) => p.series === null || p.series.d[0] <= firstFlow);
  type Event = { day: string; order: 0 | 1 | 2; i?: number; amount?: number; target?: RotationHolding[] };
  const events: Event[] = [];
  const strategyEvents = variant.kind === 'strategy' && variant.strategy ? rotationSignals(variant.strategy) : [];
  parts.forEach((p, i) => {
    if (p.series !== null && p.series.d[0] > firstFlow) events.push({ day: p.series.d[0], order: 0, i });
  });
  for (const signal of strategyEvents) if (signal.day <= today) events.push({ day: signal.day, order: 1, target: signal.target });
  const rule = variant.rebalance;
  // Threshold rule: rebalance once a component's share is more than this far from its weight (absolute).
  const band = (variant.band ?? DEFAULT_BAND) / 100;
  const months = rule === undefined ? undefined : REBALANCE_MONTHS[rule];
  if (months !== undefined) for (const day of rebalanceDays(parts, firstFlow, today, months)) events.push({ day, order: 1 });
  else if (rule === 'threshold') for (const day of checkDays(parts, firstFlow, today)) events.push({ day, order: 1 });
  for (const f of flows) events.push({ day: f.date, order: 2, amount: f.amount });
  // Stable sort: by day, then starts, rebalance, flows (each group keeps its own order).
  events.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.order - b.order));
  const executed: Flow[] = [];
  const shortfalls: Shortfall[] = [];
  const history: MixState[] = [];
  let uninvestedUntil: string | null = null;
  for (const e of events) {
    if (e.order === 0) {
      const i = e.i as number;
      units[i] += cash[i] / (parts[i].series as Series).p[0];
      cash[i] = 0;
      started[i] = true;
    } else if (e.order === 1) {
      if (e.target) {
        const target = new Map(e.target.map((h) => [h.ticker.toUpperCase(), h.weight]));
        weights = parts.map((part) => target.get(part.ticker?.toUpperCase() ?? '') ?? 0);
      }
      // A common day: every started component has a price of the day; cash of one without prices at face value.
      const prices = parts.map((p, i) => (started[i] ? (p.series?.onOrBeforeWithin(e.day) ?? (p.series === null ? 1 : null)) : null));
      const vals = parts.map((_, i) => {
        if (!started[i]) return cash[i];
        if (units[i] <= EPS) return 0;
        if (prices[i] === null) throw new PriceError('prices_missing');
        return units[i] * (prices[i] as number);
      });
      const total = vals.reduce((s, v) => s + v, 0);
      if (total <= EPS) continue;
      if (!e.target && rule === 'threshold' && Math.max(...vals.map((v, i) => Math.abs(v / total - weights[i]))) <= band + BAND_TOL) continue;
      parts.forEach((_, i) => {
        const allocation = total * weights[i];
        if (allocation <= EPS) {
          units[i] = 0;
          cash[i] = 0;
        } else if (started[i]) {
          if (prices[i] === null) throw new PriceError('prices_missing');
          units[i] = allocation / (prices[i] as number);
        } else cash[i] = allocation;
      });
    } else {
      const a = e.amount as number;
      if (a > 0) {
        executed.push({ date: e.day, amount: a });
        parts.forEach((p, i) => {
          if (started[i]) {
            if (weights[i] > EPS) {
              units[i] += (a * weights[i]) / mixPrice(p.series, e.day, openingDay)[0];
              if (p.series === null) {
                const firstSignal = strategyEvents.find((signal) => signal.day > e.day)?.day ?? null;
                if (firstSignal && (uninvestedUntil === null || firstSignal < uninvestedUntil)) uninvestedUntil = firstSignal;
              }
            }
          } else {
            cash[i] += a * weights[i];
            if (p.series === null) {
              const firstSignal = strategyEvents.find((signal) => signal.day > e.day)?.day ?? null;
              if (firstSignal && (uninvestedUntil === null || firstSignal < uninvestedUntil)) uninvestedUntil = firstSignal;
            } else {
              const first = p.series.d[0];
              uninvestedUntil = uninvestedUntil === null || first > uninvestedUntil ? first : uninvestedUntil;
            }
          }
        });
      } else {
        const total = parts.reduce((s, p, i) => {
          if (!started[i]) return s + cash[i];
          if (variant.kind === 'strategy' && units[i] <= EPS) return s;
          return s + units[i] * mixPrice(p.series, e.day, openingDay)[0];
        }, 0);
        if (total > 0 && -a <= total * (1 + 1e-12)) {
          const keep = Math.max(0, 1 - -a / total);
          units = units.map((u) => u * keep);
          cash = cash.map((c) => c * keep);
          executed.push({ date: e.day, amount: a });
        } else {
          units = new Array<number>(n).fill(0);
          cash = new Array<number>(n).fill(0);
          if (total > EPS) executed.push({ date: e.day, amount: -total });
          shortfalls.push({ date: e.day, amount: -a - total });
        }
      }
    }
    history.push({ day: e.day, cash: [...cash], units: [...units] });
  }
  let value = cash.reduce((s, c) => s + c, 0);
  parts.forEach((p, i) => {
    if (units[i] > 0) value += units[i] * (p.series?.last(today) ?? 1);
  });
  return { value, executed, shortfalls, uninvestedUntil, history };
}

/** Value of the latest state on or before `day`; null if a held component has no price then. */
export function mixValueOn(parts: Part[], history: MixState[], day: string): number | null {
  let state: MixState | null = null;
  for (const h of history) {
    if (h.day > day) break;
    state = h;
  }
  if (state === null) return 0;
  let total = state.cash.reduce((s, c) => s + c, 0);
  for (let i = 0; i < parts.length; i++) {
    if (state.units[i] > 1e-12) {
      const p = parts[i].series?.onOrBeforeWithin(day) ?? (parts[i].series === null ? 1 : null);
      if (p === null) return null;
      total += state.units[i] * p;
    }
  }
  return total;
}

/** Chart path of a mix on the sample days (days without a price for a held component are left out). */
export function mixPath(variant: Variant, history: MixState[], days: string[]): PathPoint[] {
  if (history.length === 0) return [];
  const parts = mixParts(variant);
  const out: PathPoint[] = [];
  for (const day of days) {
    const v = mixValueOn(parts, history, day);
    if (v !== null) out.push({ date: day, value: v });
  }
  return out;
}

/** The strategy's time-weighted index: one unit from the first deposit day on (see reference/oracle.py). */
export function mixIndex(variant: Variant, flows: Flow[], today: string, openingDay?: string): IndexPoint[] | null {
  const parts = mixParts(variant);
  const entry = flows.find((f) => f.amount > 0)?.date;
  if (entry === undefined) return null;
  const { history } = simulateMix([{ date: entry, amount: 1 }], variant, today, openingDay);
  const bought = variant.kind === 'strategy'
    ? entry
    : parts
        .filter((p) => p.series === null || p.series.d[0] <= entry)
        .map((p) => mixPrice(p.series, entry, openingDay)[1])
        .reduce((m, d) => (d > m ? d : m), entry);
  const days = [...new Set(parts.flatMap((p) => p.series?.d.filter((d) => d > entry && d >= bought && d <= today) ?? []))].sort();
  const index: IndexPoint[] = [[entry, 1]];
  for (const d of days) {
    const v = mixValueOn(parts, history, d);
    if (v !== null) index.push([d, v]);
  }
  return index;
}
