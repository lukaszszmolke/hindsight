# Design

## Context

The comparison engine treats every non-real line as a `Variant` (`asset | cash | mix`) simulated over the
user's netted cash flows (`src/core/simulate.ts`, `src/core/mix.ts`), reported per line by
`src/core/report.ts` and mirrored by `reference/oracle.py`. Mixes already simulate multi-asset allocations
with rebalance *events* (calendar periods or drift checks) on top of flow events — but their target weights
never change. A rotation strategy differs from a mix in exactly one respect: **the target weights are a
function of price history at the signal dates**. Everything else (flows, shortfalls, index, metrics) is
already shared. See proposal.md for motivation and `specs/strategy-rotation/spec.md` for the behavior
contract this design implements.

Constraints that shape the approach:

- Every reported number must be reproducible by `reference/oracle.py` (`npm run check`), so the signal logic
  must be a small, pure, deterministic core that both implementations carry.
- Prices come from Yahoo adjusted closes, already converted to base currency and minor-unit-normalised
  (`src/sources/yahoo.ts`, `src/sources/fx.ts`); history currently starts at the first flow
  (`src/sources/load.ts`).
- Benchmarks persist in `settings:benchmarks` as `BenchmarkDef` (~250 KB per key); readers must stay
  forward-compatible with unknown kinds.

## Goals / Non-Goals

**Goals:**

- One new variant kind, `strategy`, that plugs into the existing per-line reporting without touching the
  metric computations.
- A signal core small enough to mirror in the Python oracle and pin with golden fixtures.
- Reuse of the mix event machinery; no second simulator.
- A rule-builder dialog that is the twin of `MixDialog`, with presets that only prefill it.

**Non-Goals:**

- Backtest mode with synthetic cash flows and selectable baseline (separate change `backtest-mode`).
- Scripting/DSL, multi-timeframe signals, volatility targeting, breadth filters (future parameter additions
  to the same rule core).
- Taxes, trading costs, slippage (the model stays pre-tax and cost-free like every other line).
- Reporting per-strategy trade lists or turnover statistics (nice-to-have, later).

## Decisions

1. **Generalise `simulateMix` to time-varying target weights instead of a new simulator.** A strategy
   contributes *signal events* exactly like a mix contributes *rebalance events*; at each, the engine sets
   the holding to the event's target weights. Deposits, withdrawals, shortfalls, `uninvestedUntil` and the
   history series stay shared code. *Alternative:* a parallel `simulateStrategy` — rejected because it would
   duplicate the flow/shortfall semantics that `reference/oracle.py` pins, doubling the surface where the two
   implementations can drift.

2. **Signals live in a new pure module `src/core/rotation.ts`.** Input: the strategy definition plus the
   per-asset `Series`; output: an ordered list of `{ day, target }` signal events. It contains the whole rule
   (lookback returns, tie-break, filter, top-N weights) and no I/O or date logic beyond the calendar helpers
   in `src/core/dates.ts`. This is the unit mirrored in `reference/oracle.py` and covered by fixtures.

3. **Signal day = last common trading day of each period; execution at that day's close.** `commonDays`
   (days where every started asset has a price of that day) is reused; the period scan is the end-of-period
   counterpart of the existing `periodStarts`. Execution at the signal's own close matches published GEM
   practice ("signals and trades at the close") and keeps the strategy free of look-ahead: a signal only sees
   prices dated ≤ its day. *Alternative:* trade at the next day's close — rejected as it deviates from the
   published convention; the chosen rule is documented in `docs/MODEL.md` so results can differ slightly
   from other tools.

4. **Momentum is measured in base currency.** The lookback return uses the same converted adjusted-close
   series the chart shows, so FX effects are inside the signal and the numbers on screen remain consistent.
   *Alternative:* measure in each asset's local currency (pure asset momentum) — rejected for v1 because it
   would make the signal disagree with the displayed line returns in confusing ways.

5. **The filter's test asset is one of the candidates.** This covers the book's GEM (test on the US-market
   candidate) and the common variant (test on the selected winner) by choosing which candidate is named;
   v1 does not allow an asset that is not in the candidate list. Ties in signal value go to the candidate
   listed first, which lets a preset order candidates to reproduce "ties go to the U.S.".

6. **Warm-up fetch: `window start − lookback` in `src/sources/load.ts`.** Only strategy candidates and the
   hurdle need it. The signal in force at a flow date is the latest signal at or before it — computed even
   when that signal date lies before the window — so the first deposit buys the current holding immediately.
   If history is genuinely too short, the existing `late_start` warning semantics apply.

7. **Storage: `BenchmarkDef` with `kind: 'strategy'`, `ticker: strategyIdentity(...)`.** The identity encodes
   the ordered candidate list, lookback, top, filter (test + hurdle), defensive and cadence — order is
   semantic for candidates (tie-break) and therefore preserved. Parsing extends `parseBenchmarks`; unknown
   kinds keep being skipped by older readers, same as mixes. *Alternative:* a separate settings key —
   rejected: benchmarks are already the list UI, and one key keeps ordering and row keys (`benchKeys`)
   uniform.

8. **`Variant` gains a `strategy` payload beside `components`.** Candidates keep `points` (already in base
   currency) with a `role: 'candidate' | 'hurdle' | 'defensive'` marker; the params (lookback, top, filter,
   cadence) travel in the payload. The time-weighted index (`mixIndex`) and all metrics work unchanged
   because they only follow the history of states.

9. **UI: `StrategyDialog` clones `MixDialog`'s patterns** — `PickerCommand` for tickers, live validation
   hints, `strategyIdentity`-based duplicate detection, suggested name ("GEM (CSPX/VDEV → AGGH)"). Presets
   live in code as parameter sets that prefill the form; after saving, a strategy is an ordinary benchmark
   entry. The sentence preview is built from the same parameters, in `i18n` templates (en, de).

## Risks / Trade-offs

- [Whipsaws and concentration are inherent to 12-month rotation; users may read a backtest as a forecast] →
  the line is presented exactly like other lines, with the model's existing "describes the past, not the
  future" framing; no claims in the UI copy.
- [Published GEM backtests differ in lookback convention, tie-break and filter-target details] → conventions
  are fixed in `docs/MODEL.md`; the GEM preset is labeled "(Antonacci)" with the rule spelled out in the
  sentence preview, so what is simulated is always visible.
- [Young ETFs lack a full lookback, shrinking or degrading early signals] → excluded-from-signal semantics
  plus a live hint in the dialog when a chosen ticker's history is short; users can pick long index proxies.
- [Signal logic drifts between TypeScript and the Python oracle] → the rule core is one small module; golden
  fixtures cover filter pass/fail, ties, top-N and young-candidate exclusion on synthetic series.
- [The change lands while `key-metrics` is unmerged] → `key-metrics` touches `report.ts`, `types.ts` and the
  fixtures; implement on top of it to avoid a fixture-regeneration conflict, or regenerate fixtures once if
  it lands first.
- [Signal evaluation cost on every analysis run] → signals only need month-end slices of a handful of
  series; negligible next to the existing per-day path building.

## Migration Plan

No data migration. `parseBenchmarks` ignores unknown kinds today and gains a `strategy` branch; entries
written by this version are skipped (not misread) by older ones. Rollback is the removal of the kind and the
dialog; saved entries simply stop rendering. Manifest and permissions are unchanged.

## Open Questions

- Whether a per-line "signal changes per year" or turnover stat should eventually appear in the result table
  (does not affect the rule core, the spec or the task split).
