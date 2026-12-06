# Tasks

## 1. Model and data (no behaviour change yet)

- [ ] 1.1 Extract the per-benchmark variant construction from `src/model/analysis.ts` (points / mix / strategy → `Variant`, points clamped to the end day) into an exported helper and reuse it in `analyze()`; verify `npm test` passes unchanged, golden fixtures included (pure refactor).
- [x] 1.2 Expose each row's full-resolution time-weighted index path on `Analysis` (the same index `core/report.ts` builds for drawdowns; null where unavailable) without changing any existing output; verify drawdown and metrics tests still pass unchanged.
- [x] 1.3 Extend `src/sources/load.ts` to fetch benchmark, mix and strategy price history from `min(first, today − 15y)` (strategies keep `lookbackDate` headroom before that), memo key per (ticker, from); verify a portfolio with a recent first deposit loads series reaching ~15 years back or the data source's first day.

## 2. Growth series

- [ ] 2.1 Add `src/ui/extended.ts`: per line a flow-free growth-of-100 path over the loaded history — benchmark/mix/strategy via `simulateSingle([{date: lineStart, amount: 1}], variant, today, sampleDays(...))` × 100, the real portfolio from its time-weighted index rebased at its first covered day, the cash line flat 100; verify unit tests cover asset, mix, strategy, portfolio starting at its first cash flow and cash flat, plus the unavailable-index case.
- [ ] 2.2 Build the growth rows lazily (memo on loaded benchmark data + range, only when the growth view is active) and pass them to the chart; verify switching Value ↔ Growth ↔ Difference never re-analyses and that Value/Difference values are bit-identical to before.

## 3. Chart navigation

- [ ] 3.1 Add visible-window state (ISO day pair, ~3-day minimum span) to `ComparisonChart`, clamped to the view's available range (Value/Difference: the analysis window; Growth: the selected range ∩ loaded history); slice the rows to the window before `thinRows` and derive the value domain and time ticks (`src/ui/axis.ts` takes the visible dates) from the slice; verify marker days and tooltip values stay intact while zoomed.
- [ ] 3.2 Wire drag-select zoom (chart mouse events, selection shown as a `ReferenceArea` while dragging), wheel zoom anchored at the last hovered date (native non-passive listener preventing page scroll only over the plot), and modifier-drag panning clamped to the available range; verify each interaction in the browser and that a one-day drag changes nothing. First verify Recharts 3.7 reports the hovered date on chart mouse events; if not, use the overlay-div fallback from design.md decision 1.
- [ ] 3.3 Add the reset chip (shown only when the window differs from the available range); verify it restores the full range in every view and disappears.

## 4. Growth view (chart mode)

- [ ] 4.1 Add the `growth` mode to `src/ui/chartSeries.ts` and a third view pill next to Value/Difference: index values on the value axis, tooltip showing the index value and percent from base, legend unchanged; verify the portfolio line starts at 100 on its first cash flow and the pre-portfolio years show the other lines.
- [ ] 4.2 Show a line whose growth cannot be computed as unavailable with the existing brief-reason pattern; verify the missing-index case renders it instead of a wrong line.

## 5. Integration

- [ ] 5.1 English and German labels for the growth view, reset chip and pan hint; verify `test/i18n.test.ts` passes with no missing text in either language.
- [ ] 5.2 One-line CHANGELOG.md entry covering zoom/drag navigation and the growth view with pre-portfolio history; verify `test/changelog.test.ts` passes.
- [ ] 5.3 Run `npm run check` end to end (types, all tests, reference comparison) and `npm run test:layout` if a disposable Wealthfolio is running; manual pass: wheel zoom, drag-select, pan and reset in both views, extended history for a young portfolio, and metrics/table/date-range unchanged while zoomed.
