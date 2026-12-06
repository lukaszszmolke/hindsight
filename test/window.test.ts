import { describe, expect, it } from 'vitest';
import { addDays, daysBetween } from '../src/core/dates';
import { bookingMarkers, timeOfDay } from '../src/ui/markers';
import { thinRows } from '../src/ui/thin';
import { clampWindow, dragWindow, panWindow, rangeFromRows, sameWindow, sliceRows, zoomWindow } from '../src/ui/window';

describe('visible chart window', () => {
  const available = { from: '2024-01-01', to: '2024-01-11' };

  it('clamps at both ends and enforces a three-day minimum span', () => {
    expect(clampWindow({ from: '2023-12-01', to: '2023-12-02' }, available)).toEqual({ from: available.from, to: '2024-01-04' });
    expect(clampWindow({ from: '2024-01-10', to: '2024-01-11' }, available)).toEqual({ from: '2024-01-08', to: available.to });
    expect(clampWindow({ from: '2024-01-03', to: '2024-01-08' }, available)).toEqual({ from: '2024-01-03', to: '2024-01-08' });
  });

  it('slices inclusively and keeps booking markers and untouched tooltip values', () => {
    const rows = Array.from({ length: 11 }, (_, i) => {
      const date = addDays(available.from, i);
      return { date, actual: i * 10, depCount: i === 5 ? 1 : 0, net: 0, time: timeOfDay(date) };
    });
    const window = { from: '2024-01-04', to: '2024-01-08' };
    const visible = sliceRows(rows, window);
    expect(rangeFromRows(visible)).toEqual(window);
    expect(bookingMarkers(visible, 'actual').map((marker) => marker.date)).toEqual(['2024-01-06']);
    const thin = thinRows(visible, ['actual'], 3, (row) => Number(row.depCount) > 0);
    expect(thin.find((row) => row.full.date === '2024-01-06')?.full.actual).toBe(50);
  });

  it('zooms around an anchor, pans without changing span, and ignores a one-day drag', () => {
    const zoomed = zoomWindow(available, '2024-01-06', true, available);
    expect(zoomed.from <= '2024-01-06' && zoomed.to >= '2024-01-06').toBe(true);
    expect(daysBetween(zoomed.from, zoomed.to)).toBe(8);
    expect(panWindow(zoomed, -100, available)).toEqual({ from: available.from, to: addDays(available.from, 8) });
    expect(dragWindow('2024-01-05', '2024-01-06', available)).toBeNull();
    expect(dragWindow('2024-01-08', '2024-01-03', available)).toEqual({ from: '2024-01-03', to: '2024-01-08' });
    expect(sameWindow(available, available)).toBe(true);
    expect(sameWindow(zoomed, available)).toBe(false);
  });
});
