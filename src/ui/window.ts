import { addDays, daysBetween } from '../core/dates';

export interface DayWindow {
  from: string;
  to: string;
}

export const MIN_VISIBLE_DAYS = 3;

export function rangeFromRows(rows: Record<string, number | string | null>[]): DayWindow | null {
  if (rows.length === 0) return null;
  return { from: String(rows[0].date), to: String(rows[rows.length - 1].date) };
}

export function clampWindow(window: DayWindow, available: DayWindow, minDays = MIN_VISIBLE_DAYS): DayWindow {
  const availableDays = daysBetween(available.from, available.to);
  if (availableDays <= minDays) return available;
  const start = window.from <= window.to ? window.from : window.to;
  const end = window.from <= window.to ? window.to : window.from;
  const span = Math.min(availableDays, Math.max(minDays, daysBetween(start, end)));
  const latestStart = addDays(available.to, -span);
  const from = start < available.from ? available.from : start > latestStart ? latestStart : start;
  return { from, to: addDays(from, span) };
}

export function sliceRows<R extends Record<string, number | string | null>>(rows: R[], window: DayWindow): R[] {
  return rows.filter((row) => String(row.date) >= window.from && String(row.date) <= window.to);
}

export function sameWindow(a: DayWindow, b: DayWindow): boolean {
  return a.from === b.from && a.to === b.to;
}

export function dragWindow(start: string, end: string, available: DayWindow): DayWindow | null {
  if (Math.abs(daysBetween(start, end)) < MIN_VISIBLE_DAYS) return null;
  return clampWindow({ from: start < end ? start : end, to: start < end ? end : start }, available);
}

export function panWindow(current: DayWindow, shiftDays: number, available: DayWindow): DayWindow {
  return clampWindow({ from: addDays(current.from, shiftDays), to: addDays(current.to, shiftDays) }, available);
}

export function zoomWindow(current: DayWindow, anchor: string, zoomIn: boolean, available: DayWindow): DayWindow {
  const span = daysBetween(current.from, current.to);
  if (span <= MIN_VISIBLE_DAYS) return current;
  const nextSpan = Math.min(daysBetween(available.from, available.to), Math.max(MIN_VISIBLE_DAYS, Math.round(span * (zoomIn ? 0.8 : 1.25))));
  const position = Math.max(0, Math.min(1, daysBetween(current.from, anchor) / span));
  const from = addDays(anchor, -Math.round(nextSpan * position));
  return clampWindow({ from, to: addDays(from, nextSpan) }, available);
}
