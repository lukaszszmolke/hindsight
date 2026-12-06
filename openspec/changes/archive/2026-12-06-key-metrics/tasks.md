# Tasks

## 1. Core metrics (TypeScript)

- [x] 1.1 Extend `Drawdown` with `duration: number | null` and `recovery: string | null` and compute both inside the existing single `drawdown()` pass (recovery = first day after the trough back at the peak level within `PEAK_TOL`; duration = calendar days peak → recovery, or peak → the index's last day when unrecovered; `NO_DRAWDOWN` carries nulls). Verify: new cases in `test/drawdown.test.ts` (recovered, unrecovered at window end, no drawdown) pass.
- [x] 1.2 Add pure `topDrawdowns(index, 5)` returning the up-to-five deepest non-overlapping drawdown episodes (depth, peak, trough, recovery | null) ranked by depth, and verify in tests that the deepest episode equals `drawdown()`'s max/peak/trough and that recovered, unrecovered and nested episodes rank correctly.
- [x] 1.3 Add pure `annualizedReturn(index)` (365.25-day year) and `volatility(index)` (√252 on consecutive-day returns) plus the null rules (single-point index → both null; zero volatility → `sharpe` null, cash → cagr 0 / volatility 0 / sharpe null). Verify: unit tests cover a known multi-year index, a sub-year window, a flat index and a single point.
- [x] 1.4 Extend `Report` with `cagr`, `volatility`, `sharpe` and compute them in `report.ts` from the same index already passed to `drawdown()` (cash special case alongside `NO_DRAWDOWN`). Verify: `test/core.test.ts` and the golden fixtures cover the new fields for asset, mix and actual lines (`npm test` passes except golden expectations not yet regenerated).
- [x] 1.5 Document the conventions in `docs/MODEL.md` (CAGR over the index, volatility √252, Sharpe rf = 0, drawdown duration and recovery, drawdown episodes for the chart bands) and verify the documented formulas match the unit tests from 1.1–1.3.

## 2. Reference model and goldens

- [x] 2.1 Mirror the four metrics, drawdown duration/recovery and the episode scan in `reference/oracle.py` (its `drawdown()`, `top_drawdowns()` and the report dict) and extend its model notes; verify `python3 -I scripts/check_oracle.py` runs clean and the oracle's deepest episode matches its worst drawdown.
- [x] 2.2 Extend `compareRuns` in `src/core/compare.ts` to diff the new fields and regenerate the golden expectations with `npm run fixtures`; verify `test/golden.test.ts` passes for all five synthetic fixtures and `compareRuns` still detects a deliberate difference.

## 3. UI — KeyFacts in the result table and chart bands

- [x] 3.1 Add "CAGR p.a.", "Volatility p.a." and "Sharpe (rf 0%)" columns to the desktop table (values identical in nominal and real views, per design decision 1), reusing the unavailable-cell pattern with its brief reason; verify each line shows one value per metric and unavailable lines show the reason.
- [x] 3.2 Extend `drawdownState` (`src/model/drawdownText.ts`) and the Max DD cell's detail (hover) with the recovery date and duration in days; verify recovered (date + days), unrecovered (– + days to window end) and no-drawdown render correctly.
- [x] 3.3 Show the same figures in the mobile row's expanded detail; verify at a narrow width and run `npm run test:layout` (layout integration verification skipped per user request; no disposable Wealthfolio was running).
- [x] 3.4 Draw the drawdown-period bands on the existing `ComparisonChart` (red date-range shading for the line selected in the result table, peak → recovery or window end, deeper periods more prominent, under the lines and markers); verify the bands match `topDrawdowns` of the selected line in both chart modes and that flat or unavailable lines show none.
- [x] 3.5 Add the bands toggle button next to `MarkerToggle` (same icon-button pattern, `aria-pressed`, tooltip, session state, off by default) and verify toggling adds and removes the bands without changing anything else on the chart.
- [x] 3.6 Add English and German labels and short info texts (CAGR vs MWR, what the bands mean) for the table and the toggle; verify `test/i18n.test.ts` passes and no text is missing in either language.

## 4. Integration

- [x] 4.1 Add a one-line CHANGELOG.md entry covering the new metrics and the drawdown-period bands and verify `test/changelog.test.ts` passes (entry stays on one line).
- [x] 4.2 Run `npm run check` end to end and verify types, all tests and the reference-model comparison pass together.
