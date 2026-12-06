import type { DrawdownEpisode } from '../core/drawdown';

export interface DrawdownBand {
  start: string;
  end: string;
  opacity: number;
}

/** Convert depth-ranked episodes to chart ranges; deepest periods have the strongest fill. */
export function drawdownBands(episodes: DrawdownEpisode[], windowEnd: string): DrawdownBand[] {
  return episodes.slice(0, 5).map((episode, i) => ({
    start: episode.peak,
    end: episode.recovery ?? windowEnd,
    opacity: 0.22 - i * 0.025,
  }));
}

/** Toggle visibility without changing the chart data or the computed ranges. */
export function visibleDrawdownBands(enabled: boolean, episodes: DrawdownEpisode[] | null, windowEnd: string): DrawdownBand[] {
  return enabled && episodes ? drawdownBands(episodes, windowEnd) : [];
}
