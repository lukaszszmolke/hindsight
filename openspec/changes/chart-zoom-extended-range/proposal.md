# Proposal

## Why

The comparison chart's time axis is static: the visible window always equals the selected analysis range, so there is no way to zoom into a spike, drag across a period, or pan — the everyday interactions of monitoring tools like Dynatrace. And the chart can never look further back than the portfolio's first cash flow: exactly the window that is too short when judging a new strategy or ETF candidate. A portfolio started in 2021 cannot show what a candidate did in 2015 or 2008.

## What Changes

- **Interactive zoom on the comparison chart**: mouse wheel zooms the time axis in and out around the cursor; dragging across the plot selects a period and zooms to it (as in Dynatrace); the visible window can be panned; a reset control returns to the full range. The value axis rescales to the visible window.
- **History beyond the portfolio's first cash flow** ("extended range"): benchmark, mix and strategy lines can be shown back to the start of their fetched price history (up to ~15 years), presented as flow-free growth of 100 (each line's growth, no deposits), so a strategy or ETF candidate can be judged over a much longer period than the portfolio exists. The real portfolio line starts at its first cash flow. This is a third chart view alongside Value and Difference ("Growth"), so Value/Difference keep their exact current meaning.
- **Price history fetched from a longer horizon** — benchmark and strategy series are loaded from up to ~15 years back instead of from the first cash flow (strategies additionally keep their lookback headroom).
- **Zoom is chart-local**: the analysis window, the metrics (RETURN/CAPITAL), the result table and the date-range selector keep their current semantics; zooming never recomputes the analysis.

Out of scope (kept deliberately small): touch pinch-zoom on mobile (drag on touch conflicts with page scroll), zoom-driven recomputation of the headline metrics, a PLN-denominated hypothetical investment for the extended range, overview/brush strip.

## Capabilities

### New Capabilities
- `chart-timeline`: exploring the comparison chart over time — zooming and panning the visible window, drag-selecting a period to zoom to, resetting the view, and showing comparison lines before the portfolio's first cash flow as growth-of-100 lines.

### Modified Capabilities

None — no main specs exist yet (earlier behaviour lives in the unarchived `key-metrics` and `strategy-backtests` changes; their requirements are untouched).

## Impact

- `src/ui/ComparisonChart.tsx` — visible-window state, wheel/drag handlers, reset control, visible-window value-axis domain.
- `src/ui/axis.ts` — time ticks computed from the visible window instead of the whole range.
- `src/ui/chartSeries.ts` — the `growth` chart mode (flow-free growth-of-100 lines).
- `src/ui/extended.ts` (new, small) — growth series for the extended range, built with the existing single-asset simulation or mix simulation on a single unit invested at the line start; the real portfolio's line comes from its existing time-weighted index.
- `src/model/analysis.ts` — extract variant building into a shared helper reused by the extended-range builder (no behaviour change to existing metrics); expose the per-row time-weighted index paths needed by the growth view.
- `src/sources/load.ts` — fetch benchmark price history from a longer horizon.
- `src/ui/App.tsx`, `src/i18n/en.json`, `src/i18n/de.json` — wiring and labels.
- `test/` (vitest) — growth-series and window/tick helper tests.
- No new dependencies: Recharts 3.7 already supports controlled axis domains and drag selection. Core simulation, metrics and host integration are untouched.
