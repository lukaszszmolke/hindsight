# Proposal

## Why

Hindsight answers "would a different investment have done better with my money?", but each line today shows only the gain difference, the money-weighted return (XIRR) and a single max-drawdown number. A higher-returning alternative cannot be judged without knowing how much it swung on the way — the risk context is missing. A small set of per-line risk/return metrics ("KeyFacts") closes that gap without changing the model or the page's shape.

## What Changes

- Add four metrics per comparison line, computed on the time-weighted index the app already builds per line (and currently discards after the max-drawdown pass):
  - **Annualized return (CAGR)** of the time-weighted index — complementing XIRR, which answers a different question (what the cash flows earned, not how the line grew).
  - **Annual volatility** — annualized standard deviation of daily index returns (√252 convention).
  - **Sharpe ratio** — with a risk-free rate fixed at 0% (so CAGR over volatility), no UI for the rate.
  - **Worst drawdown duration and recovery date** — extending the existing max-drawdown result (which already carries peak and trough) with how long it lasted and when the index recovered (never → `null`).
- Extend the existing result table (columns = portfolio + benchmark lines) with these metrics; that table becomes the KeyFacts output. No new panel or chart.
- Extend `Drawdown` and `Report` in the core model accordingly; values computed in the same pass that computes max drawdown today.
- Keep the reference model (`reference/oracle.py`) and the golden tests in sync with every new number.
- **Chart bands for drawdown periods:** shade the five deepest drawdown periods of the selected line as red date-range bands over the existing comparison chart (peak → recovery or window end, deeper periods more prominent), behind a dedicated toggle button — off by default, like the deposit/withdrawal marker toggle.
- **Out of scope** (deliberately, to keep the change small): a top-5 drawdown periods *table* (the shaded bands are in, the numbers table is not), underwater chart, calendar-year returns, inflation-adjusted (real) variants of the new metrics, and Calmar / Sortino / VaR / Alpha / Beta.

## Capabilities

### New Capabilities

- `performance-metrics`: per-line return and risk metrics — annualized return, annual volatility, Sharpe ratio, and worst-drawdown duration and recovery — computed on the line's time-weighted index and reported alongside the existing comparison figures.

### Modified Capabilities

(none — the project has no main specs yet)

## Impact

- `src/core/drawdown.ts` — derive the new metrics from the time-weighted index; extend the drawdown pass with duration/recovery; add the drawdown-episode scan feeding the chart bands.
- `src/core/types.ts` — `Drawdown` gains duration/recovery; `Report` gains `cagr`, `volatility`, `sharpe`.
- `src/core/report.ts` — compute the new values in the existing pass over `assetIndex` / `mixIndex` / `actualIndex`.
- `reference/oracle.py` — mirror the same computations (project rule: `npm run check` runs the reference model).
- `src/ui/ResultTable.tsx`, `src/ui/i18n.ts`, `src/model/drawdownText.ts` — render the new rows and tooltips in English and German.
- `src/ui/ComparisonChart.tsx` and a toggle control following `src/ui/MarkerToggle.tsx` — drawdown-period bands behind an on/off button, labels in English and German.
- Tests: `test/golden.test.ts`, `test/drawdown.test.ts` and fixtures updated; no new dependencies, no manifest/permission changes.
