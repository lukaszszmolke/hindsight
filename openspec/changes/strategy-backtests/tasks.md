# Tasks

## 1. Strategy definition and storage

- [x] 1.1 Add the `strategy` variant kind and its definition types in `src/core/types.ts` (ordered candidates with roles, lookback months, top N, filter with test and hurdle, defensive asset, cadence) and verify `npm run check` type-checking passes with all existing tests green
- [x] 1.2 Implement `validStrategy` and `strategyIdentity` in `src/model/settings.ts` and extend `parseBenchmarks`; verify new unit tests cover invalid definitions (duplicate ticker, top above candidate count, filter without defensive asset), identity canonicalisation and a save/load round trip

## 2. Signal core

- [x] 2.1 Implement lookback total-return measurement and top-N selection with order tie-break and short-history exclusion in `src/core/rotation.ts`; verify unit tests on synthetic series cover a 100 % winner, the tie-break and exclusion of a candidate without a full lookback
- [x] 2.2 Implement the absolute filter (test asset against the hurdle, failure holds the defensive asset at 100 %) and verify unit tests cover both filter paths
- [x] 2.3 Implement signal days (last common trading day of each monthly or quarterly period) and the signal-event list using only prices dated at or before each signal day; verify unit tests cover both cadences and assert no signal sees a price after its own date
- [x] 2.4 Document the signal conventions (base-currency measurement, tie-break, filter semantics, warm-up, execution at the signal close) in `docs/MODEL.md` and verify the documented rules match the behavior the rotation unit tests assert

## 3. Simulation, reporting and reference model

- [x] 3.1 Generalise `src/core/mix.ts` from fixed weights to time-varying target weights and drive it from strategy signal events, with flows buying and selling the current holding and never leaving it negative; verify `test/mix.test.ts` stays green and new tests cover a mid-period deposit and an uncovered withdrawal on a strategy line
- [x] 3.2 Wire the strategy line through `src/model/analysis.ts` and `src/core/report.ts` (time-weighted index, XIRR, gain difference, drawdown, key metrics); verify an analysis test shows a strategy row reporting the same metric set as a mix row
- [x] 3.3 Mirror the rotation rule and strategy simulation in `reference/oracle.py` and add golden fixtures (filter pass and fail, tie-break, short-history candidate, top-N equal weight); verify `npm run check` passes with `test/golden.test.ts` comparing the fixtures

## 4. Price history warm-up

- [x] 4.1 Extend `src/sources/load.ts` to fetch strategy candidates and the hurdle from `window start − lookback months`; verify a unit test asserts the extended fetch window for strategy assets while plain benchmarks keep their current window

## 5. Rule-builder UI and release copy

- [x] 5.1 Build `src/ui/StrategyDialog.tsx` on the `MixDialog` patterns (ticker picker, live validation hints, duplicate detection, plain-language sentence preview) with English and German labels; verify component tests cover the validation hints and preview text and `test/i18n.test.ts` passes
- [x] 5.2 Add the presets ("GEM (Antonacci)", "Top-1 12M") that prefill the form and the "Create a strategy…" entry in `src/ui/BenchmarkPicker.tsx`; verify a test asserts the GEM preset fills a 12-month signal, top 1, a filter with hurdle and defensive asset and monthly cadence
- [x] 5.3 Wire strategy rows through `src/ui/App.tsx` (result table, charts, removal, badges) and update the README feature list and `CHANGELOG.md`; verify `npm run check` and `test/changelog.test.ts` pass

## Workflow follow-up

- Review the plan, then start the apply workflow ("openspec apply") to implement it.
- Archive the change once implementation is complete and reviewed.
