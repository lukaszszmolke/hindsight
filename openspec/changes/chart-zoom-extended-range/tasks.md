# Tasks

## Verification ownership

Automated tests, builds, oracle checks and layout scripts are intentionally not run by the implementation agent at the user's request. The user will manually verify the behavior; existing automated test files remain in the repository.

## 1. Model and data (no behaviour change yet)

- [ ] 1.1 Extract the per-benchmark variant construction from `src/model/analysis.ts` (points / mix / strategy → `Variant`, points clamped to the end day) into an exported helper and reuse it in `analyze()`; the user manually confirms the existing outputs remain unchanged (pure refactor).
- [x] 1.2 Expose each row's full-resolution time-weighted index path on `Analysis` (the same index `core/report.ts` builds for drawdowns; null where unavailable) without changing any existing output; the user manually confirms existing metrics and drawdown behavior remains unchanged.
- [x] 1.3 Extend `src/sources/load.ts` to fetch benchmark, mix and strategy price history from `min(first, today − 15y)` (strategies keep `lookbackDate` headroom before that), memo key per (ticker, from); the user manually confirms a recent portfolio loads history reaching ~15 years back or the data source's first day.

## 2. Growth series

- [x] 2.1 Add `src/ui/extended.ts`: per line a flow-free growth-of-100 path over the loaded history — assets via `simulateSingle` and mix/strategy via `simulateMix` + `mixPath`, using one unit invested at `lineStart` and `sampleDays(...)`, rebased × 100; the real portfolio uses its time-weighted index rebased at its first covered day, cash is flat 100; the user manually checks the asset, mix, strategy, portfolio, cash and unavailable-index cases.
- [x] 2.2 Build the growth rows lazily (memo on loaded benchmark data + range, only when the growth view is active) and pass them to the chart; the user manually confirms switching Value ↔ Growth ↔ Difference leaves the analysis unchanged and preserves Value/Difference behavior.

## 3. Chart navigation

- [x] 3.1 Add visible-window state (ISO day pair, ~3-day minimum span) to `ComparisonChart`, clamped to the view's available range (Value/Difference: the analysis window; Growth: the selected range ∩ loaded history); slice the rows to the window before `thinRows` and derive the value domain and time ticks (`src/ui/axis.ts` takes the visible dates) from the slice; the user manually checks marker days and tooltip values while zoomed.
- [ ] 3.2 Wire drag-select zoom (chart mouse events, selection shown as a `ReferenceArea` while dragging), wheel zoom anchored at the last hovered date (native non-passive listener preventing page scroll only over the plot), and modifier-drag panning clamped to the available range; the user manually verifies each interaction and that a one-day drag changes nothing. Recharts 3.7 `activeLabel` support was confirmed from the installed API.
- [x] 3.3 Add the reset chip (shown only when the window differs from the available range); the user manually verifies it restores the full range in every view and disappears.

## 4. Growth view (chart mode)

- [x] 4.1 Add the `growth` mode to `src/ui/chartSeries.ts` and a third view pill next to Value/Difference: index values on the value axis, tooltip showing the index value and percent from base, legend unchanged; the user manually verifies the portfolio line starts at 100 on its first cash flow and pre-portfolio years show the other lines.
- [x] 4.2 Show a line whose growth cannot be computed as unavailable with the existing brief-reason pattern; the user manually verifies a missing-index case is shown as unavailable, not as a false line.

## 5. Integration

- [x] 5.1 Add English and German labels for the growth view, reset chip and pan hint; the user manually reviews the strings in both languages.
- [x] 5.2 Add a one-line `CHANGELOG.md` entry covering zoom/drag navigation and the growth view with pre-portfolio history.
- [ ] 5.3 User manually verifies wheel zoom, drag-select, pan and reset in Value, Difference and Growth; extended history for a young portfolio; and unchanged metrics, table and date-range while zoomed. Automated checks are intentionally not run at the user's request.
