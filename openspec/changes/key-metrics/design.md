# Design

## Context

See `proposal.md` — Why. Constraints that shape the approach:

- `runDetailed` in `src/core/report.ts` already builds a per-line time-weighted index — `assetIndex` (assets), `mixIndex` (mixes), `actualIndex` (the real portfolio) — and passes it to `drawdown()`, which returns only `{max, peak, trough}`. The index is then discarded.
- The result table (`src/ui/ResultTable.tsx`) shows **lines as rows**, metrics as columns, with a nominal/real view switch (`viewModel.ts`). Gain and MWR have both variants; max drawdown is nominal in both views by model definition (real figures are derived by deflating flows, there is no real index).
- Correctness is defined by `reference/oracle.py` (Python mirror of the model) and the golden tests; `npm run check` runs types, tests and the reference model. The oracle's model notes and `docs/MODEL.md` document the metric conventions.
- The project's year convention is 365.25 days (`unit` in `report.ts`, used by XIRR).

## Goals / Non-Goals

**Goals:**
- Four new per-line metrics computed on the existing index in the existing pass — no new data fetches, no architectural change.
- Duration/recovery of the worst drawdown derived inside the same single pass that finds it.
- Every new number mirrored in `reference/oracle.py` and checked by the golden tests in the same change.

**Non-Goals:**
- Real (inflation-adjusted) variants of the new metrics; a user-configurable risk-free rate.
- A drawdown-periods table (the episode data feeds the chart bands only), an underwater chart, calendar-year returns.
- Any change to the simulation, cash-flow or PME model itself.

## Decisions

1. **Metrics are nominal in both views, mirroring max drawdown.** The real view already shows the nominal drawdown unchanged, so the four metrics follow the same rule: one value per line, identical in both views. Alternative rejected: real variants — would require a deflated index, a concept the model does not have (real figures come from deflating flows); hiding the rows in the real view — inconsistent with the drawdown row.

2. **Pure functions over `IndexPoint[]`, computed where the index already exists.** `drawdown.ts` (or a sibling module) gains `annualizedReturn(index)`, `volatility(index)`, `sharpe(cagr, vol)`; `report.ts` calls them next to `drawdown(...)` and stores only the scalars in `Report`. Alternative rejected: keeping the index on `Report` and computing in the UI — bloats the golden comparison payloads and moves math out of the core.

3. **Conventions:** CAGR over a 365.25-day year (same `unit` as XIRR); volatility as the standard deviation of consecutive-day index returns annualized by √252; Sharpe = CAGR / volatility with the risk-free rate fixed at 0%. Alternatives rejected: a configurable risk-free rate (UI and spec surface for little gain), a 252-day year for CAGR (the project is calendar-based throughout).

4. **Duration/recovery inside the existing `drawdown()` pass.** After the trough of the worst drawdown, recovery is the first index day whose level reaches the peak's level again (same `PEAK_TOL` as today); duration is calendar days peak → recovery, or peak → the index's last day (window end) when unrecovered. `Drawdown` becomes `{max, peak, trough, duration: number | null, recovery: string | null}`, with `NO_DRAWDOWN` carrying nulls. Alternative rejected: computing recovery in a later separate pass — peak and trough are already known in this one.

5. **Degenerate cases return nulls, not numbers.** Single-point index (no elapsed days): CAGR, volatility and Sharpe are null. Zero volatility (cash line, flat index): Sharpe is null, CAGR 0 and volatility 0 — the cash line keeps its current special case (`NO_DRAWDOWN`) and gets its metrics hardcoded the same way. This matches the existing `irr: null` / `drawdown: null` "unavailable" pattern.

6. **UI: three new columns, one enriched cell.** Desktop table gains "CAGR p.a.", "Volatility p.a." and "Sharpe (rf 0%)" columns; the Max DD cell's existing hover detail (via `drawdownState`) gains the recovery date and duration. Mobile rows show the same figures in their expanded detail. Unavailable values reuse the existing `ddUnavailable` pattern and its brief reason. Labels get short info texts (en/de) like the existing figures.

7. **Episode scan feeds the bands.** A pure `topDrawdowns(index, 5)` returns the up-to-five deepest non-overlapping drawdown episodes (each: depth, peak, trough, recovery | null), ranked by depth. The existing `drawdown()` result must equal the deepest episode (max, peak, trough); tests and the oracle assert this consistency. Alternative rejected: deriving the single worst drawdown from the episode list — keeping `drawdown()` untouched preserves its oracle-checked behavior.

8. **Bands on the main chart behind their own toggle.** The bands are date ranges drawn with recharts `ReferenceArea` on the existing `ComparisonChart`, for the line selected in the result table (default: the real portfolio), in both chart modes; deeper periods get a stronger red fill (as in the reference screenshot). A dedicated toggle button sits next to `MarkerToggle`, same icon-button pattern (`aria-pressed`, tooltip en/de), session state, **off by default** like the marker toggle (`useState(false)`). Alternatives rejected: a separate bands chart (a new component duplicating the main chart's line), bands for every line at once (unreadable), persistence beyond the session (the marker toggle does not persist either).

## Risks / Trade-offs

- [Oracle/golden drift: a number computed on one side only] → add each metric to `reference/oracle.py` and the TS core in the same commit; `npm run check` gates both. Update the oracle's model notes and `docs/MODEL.md` conventions as part of the change.
- [Table width: three extra columns crowd narrow desktop widths] → short labels and the existing compact formatting; below `md` the card layout already switches to per-line rows, so nothing new is needed there.
- [CAGR vs MWR confusion (two "per year" numbers)] → distinct labels ("CAGR p.a." vs the existing "MWR p.a.") and an info text stating that CAGR describes the line's growth while MWR weighs the user's cash flows.
- [Sub-year windows make CAGR noisy] → accepted: the spec requires reporting it anyway (extrapolated), consistent with how MWR is labeled per period on short windows.
- [Chart clutter: bands, markers and lines on one chart] → translucent band fill drawn under the lines and markers, toggle off by default so the default chart is unchanged.

## Migration Plan

Additive only: no persisted data, no manifest or permission changes, no dependency changes. No migration; reverting the change restores the previous table.

## Open Questions

None.
