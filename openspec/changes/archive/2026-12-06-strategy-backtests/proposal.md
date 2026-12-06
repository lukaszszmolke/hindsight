# Proposal

## Why

Hindsight can only replay your cash flows into static holdings: a single ticker, cash, or a fixed mix with a
rebalancing rule. Rule-based tactical strategies — momentum rotation such as Gary Antonacci's Global Equity
Momentum (GEM) — cannot be expressed at all, because their allocation changes over time in response to price
signals. Users researching such strategies want the same honest answer Hindsight gives for static benchmarks:
"what would this strategy have done with my money, and how did it swing on the way?"

## What Changes

- **New comparison variant kind `strategy`** next to `asset | cash | mix`: a momentum rotation strategy with a
  declarative definition — candidate assets, a signal (total return over a lookback of N months), a selection
  rule (top 1…N, equal weight), an optional absolute-momentum filter with a hurdle asset, a defensive asset
  held when the filter fails, and a rebalance cadence (monthly or quarterly). Each signal date the strategy
  holds the selected asset at 100 % (or top-N at equal weights); it switches only when the signal changes.
- **Rule-builder UI (`StrategyDialog`)** mirroring `MixDialog`: preset templates ("GEM (Antonacci)", "Top-1
  12M", …) prefill the form; presets are only parameter sets, and a created strategy is an ordinary, editable
  benchmark definition. A live sentence preview spells the rule out in words before saving.
- **Lookback warm-up in data loading**: strategy candidates are fetched from `window start − lookback months`
  (today `load.ts` starts at the first flow), so the first signal has a full measurement window.
- **Signal conventions fixed and documented**: momentum is measured on total-return series in base currency
  (Yahoo adjusted closes, converted like every other price); signals are decided at the close of the last
  common trading day of the period and executed at that same close. No look-ahead is possible by
  construction — a signal only uses prices at or before its day.
- **Storage**: strategy definitions live in `settings:benchmarks` with `kind: "strategy"` and a canonical
  identity string (like `mixIdentity`), so equal definitions deduplicate. Older readers that do not know the
  kind skip the entry, same as mixes today.
- **A strategy is a normal comparison line**: same money-weighted return (XIRR), gain difference, max drawdown
  and key metrics (CAGR, volatility, Sharpe) as every other line, computed on its time-weighted index.
- **Out of scope** (deliberate, to keep this change small): backtest mode with synthetic cash flows and a
  selectable baseline (separate change `backtest-mode`); user scripting or a DSL; multi-timeframe signals,
  volatility targeting, breadth filters (future extensions of the same declarative rule); taxes and costs —
  the model stays pre-tax as today.

## Capabilities

### New Capabilities

- `strategy-rotation`: rule-based momentum rotation strategies as first-class comparison lines — declarative
  strategy definitions (candidates, signal, selection, optional absolute filter, defensive asset, cadence),
  warm-up data, signal evaluation at period ends without look-ahead, and UI to configure strategies from
  presets or from scratch.

### Modified Capabilities

(none — the project has no main specs yet)

## Impact

- `src/core/types.ts` — `VariantKind` gains `strategy`; strategy definition types.
- `src/core/rotation.ts` (new) — signal computation and target allocation per signal date; pure and
  deterministic, mirrored by `reference/oracle.py`.
- `src/core/mix.ts` — simulation generalised from fixed weights to time-varying target weights (the strategy
  reuses the event machinery: signal days behave like rebalance days).
- `src/model/settings.ts` — `BenchmarkDef` with `kind: "strategy"`, `validStrategy`, `strategyIdentity`,
  parsing/migration; `strategyIdentity` gives the stored ticker of the entry.
- `src/sources/load.ts` — lookback warm-up window for strategy candidates.
- `src/ui/StrategyDialog.tsx` (new), `src/ui/BenchmarkPicker.tsx`, `src/ui/App.tsx` — rule builder with
  presets, validation hints and duplicate detection, following the `MixDialog` patterns.
- `src/i18n/en.json`, `src/i18n/de.json` — new labels and the sentence preview.
- `reference/oracle.py` — reference implementation of the strategy simulation (project rule: `npm run check`).
- `docs/MODEL.md` — signal timing, warm-up and momentum-currency conventions.
- Tests: new unit tests and golden fixtures for rotation signals and the strategy path; no new dependencies;
  no manifest or permission changes (Yahoo Finance access is already declared).
