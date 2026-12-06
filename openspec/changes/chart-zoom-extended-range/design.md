# Design

## Context

See proposal.md — Why. What shapes the approach:

- The chart is a Recharts 3.7 `LineChart` (`src/ui/ComparisonChart.tsx`): daily chart rows + booking days (`sampleDays` in `core/simulate.ts`), thinned per line to ~400 points by LTTB (`src/ui/thin.ts`), time ticks over the whole range from `src/ui/axis.ts`, views `value` / `difference` via `src/ui/chartSeries.ts`.
- `src/model/analysis.ts` computes rows and chart paths over the cash-flow window through `core/report.ts`; the per-row full-resolution time-weighted index already exists there (it feeds drawdowns) but is not exposed.
- `src/sources/load.ts` fetches benchmark prices from the first cash flow (`from = first`); strategies fetch from `lookbackDate(first, lookbackMonths)`.
- `core/simulate.simulateSingle(flows, variant, today, days)` returns the value path for assets and cash; mixes and strategies use `simulateMix` + `mixPath` for the growth view.

## Goals / Non-Goals

**Goals:**
- Chart-local navigation (wheel zoom, drag-select zoom, pan, reset) in every view, with axes describing only the visible window.
- Growth view reusing the existing simulation and index machinery; no new financial math.
- Keep Value/Difference semantics, metrics and the analysis pipeline byte-identical.

**Non-Goals:**
- Touch pinch-zoom; recomputing metrics from the zoomed window; PLN-denominated pre-portfolio investment lines; an overview/brush strip; new dependencies.

## Decisions

1. **Viewport is local state in `ComparisonChart`** — an ISO day pair `{from, to}` clamped to the view's available range with a ~3-day minimum span. Interactions read the hovered date from the chart's mouse events (Recharts reports the active label per event), so no pixel→date math is needed; wheel zoom uses the last hovered date (tracked on mouse move) as its anchor, from a native non-passive `wheel` listener on the wrapper so page scroll can be prevented while zooming. *Alternative:* driving the host's date-range selector and re-analysing on every zoom — rejected (spec: navigation must not change the analysis; and it would re-run the simulation per wheel tick).
   *Fallback if Recharts 3.7's chart-level mouse events lack the hovered date:* a transparent overlay div over the plot with pixel→date mapping from the known axis geometry — the spec and tasks are unchanged by which of the two is used.

2. **Growth series = the existing simulation with a single unit invested.** Asset lines use `simulateSingle([{ date: lineStart, amount: 1 }], variant, today, sampleDays(lineStart, today))`; mix and strategy lines use the existing `simulateMix` + `mixPath` pair with those same flows and days, rebased ×100. This reuses the model already validated against the oracle without widening core simulation APIs. The real portfolio's line is its existing time-weighted index rebased at its first covered day (gaps → unavailable, same brief-reason pattern as drawdowns); the cash line is flat 100. *Alternative:* raw price ratios — rejected: wrong for mixes and strategies, and duplicates model logic in the UI.

3. **Base day is the line's own first available day and never changes while navigating** (zoom/pan keeps values stable; only the window moves). *Alternative:* rebase at the visible window start — rejected: every zoom step would revalue all lines and hide drift.

4. **Available range depends on the view**: Value/Difference keep the analysis window exactly as today; Growth spans the selected range ∩ loaded history (this is where pre-portfolio years appear). Zoom, drag-select and pan clamp to the current view's available range. *Alternative:* one extended range in all views — rejected: would silently change Value's cash-flow meaning.

5. **History horizon in `load.ts`**: fetch from `min(first, today − 15y)` per ticker (strategies: `lookbackDate` of that start), memo key includes `from`. The payload cost is a few thousand daily points per ticker and the loader already caches per (ticker, from). *Alternative:* lazy re-fetch on zoom-out — rejected: stateful loading for a rare gain.

6. **Growth rows are built lazily** (memo on the loaded benchmark data + range, only when the growth view is active) and thinned by the existing `thinRows` per visible slice, so the Value view's cost is unchanged and zoomed windows get full local detail.

7. **Variant construction is extracted** from `analyze()` into a shared helper (same file, exported) so the growth builder cannot drift from the analysis variants. Pure refactor; the user manually verifies behavior remains unchanged. Existing automated tests and goldens remain in the repository but are not run by the implementation agent at the user's request.

## Risks / Trade-offs

- [Recharts 3.7 event API differs from the 2.x examples this pattern is known from] → a short verification step is the first implementation task; the overlay fallback keeps the rest of the plan valid.
- [Wheel zoom scrolling the page instead] → non-passive native listener, `preventDefault` only while the pointer is over the plot; degraded gracefully when the listener cannot attach.
- [Zoomed viewport surviving a view switch] → viewport is kept (all views share the timeline); axes rescale — no invalid state.
- [15 years of daily points × N lines] → render cost bounded by LTTB thinning to ~400 points per line per window; growth paths built only in growth mode.
- [The portfolio's time-weighted index missing (valuation gaps)] → the line shows as unavailable with the existing brief reason; no new failure mode.
- [Automated tests and layout checks exist in the repo] → they are intentionally not run by the implementation agent at the user's request; the user performs the manual acceptance pass in task 5.3.

## Migration Plan

Additive only — no settings or data-format changes; rollback is a revert. Existing saved ranges keep working: a stored preset or custom range parses as today.

## Open Questions

- The exact pan binding (modifier-drag vs. dragging along the axis strip) is a UI detail the specs deliberately leave as "the pan gesture"; settle it during implementation by feel.
