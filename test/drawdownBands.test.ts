import { describe, expect, it } from 'vitest';
import { drawdownBands, visibleDrawdownBands } from '../src/ui/drawdownBands';

describe('chart drawdown bands', () => {
  it('uses recovery or window end and gives deeper episodes stronger shading', () => {
    expect(drawdownBands([
      { depth: -0.4, peak: '2024-01-01', trough: '2024-01-03', recovery: '2024-01-05' },
      { depth: -0.2, peak: '2024-02-01', trough: '2024-02-02', recovery: null },
    ], '2024-03-01')).toEqual([
      { start: '2024-01-01', end: '2024-01-05', opacity: 0.22 },
      { start: '2024-02-01', end: '2024-03-01', opacity: 0.195 },
    ]);
  });

  it('draws no bands without episodes and caps at five', () => {
    expect(drawdownBands([], '2024-03-01')).toEqual([]);
    const episodes = Array.from({ length: 6 }, (_, i) => ({
      depth: -(i + 1) / 10,
      peak: `2024-01-0${i + 1}`,
      trough: `2024-01-0${i + 2}`,
      recovery: null,
    }));
    expect(drawdownBands(episodes, '2024-03-01')).toHaveLength(5);
  });

  it('toggle changes only whether the precomputed bands are visible', () => {
    const episodes = [{ depth: -0.4, peak: '2024-01-01', trough: '2024-01-03', recovery: '2024-01-05' }];
    expect(visibleDrawdownBands(false, episodes, '2024-03-01')).toEqual([]);
    expect(visibleDrawdownBands(true, episodes, '2024-03-01')).toEqual(drawdownBands(episodes, '2024-03-01'));
    expect(visibleDrawdownBands(true, null, '2024-03-01')).toEqual([]);
  });
});
