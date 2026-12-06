# Strategy Rotation Specification

## Purpose

Lets a comparison line be a rule-based momentum rotation strategy — such as Antonacci's Global Equity
Momentum — defined declaratively in the UI (candidates, signal, selection, optional absolute filter, defensive
asset, cadence) and simulated over the user's real cash flows with the same fidelity and metrics as static
benchmarks.

## Requirements

### Requirement: Declarative strategy definition
A rotation strategy SHALL be defined by: two or more candidate assets, a lookback in whole months, a selection
count (top N, equal weight), an optional absolute filter naming a test asset and a hurdle asset, an optional
defensive asset (required when the filter is set), and a cadence (monthly or quarterly). An invalid definition
MUST NOT be saved.

#### Scenario: Valid definition saved
- **WHEN** the user defines two candidates, a 12-month lookback, top 1, a filter with test asset and hurdle, a defensive asset and monthly cadence
- **THEN** the definition is saved and offered as a comparison line

#### Scenario: Invalid definition rejected
- **WHEN** the definition has a duplicate candidate ticker, a selection count above the candidate count, or a filter without a defensive asset
- **THEN** it cannot be saved and the form explains what is wrong

### Requirement: Signal schedule
The strategy SHALL decide its holding at the close of the last common trading day of each period (the period
rule of the chosen cadence), and hold that allocation until the next signal date. A signal MUST use only
prices dated at or before its own date.

#### Scenario: Monthly cadence
- **WHEN** the strategy runs over several months
- **THEN** it evaluates exactly one signal per month, at the close of the last day on which every started candidate and the hurdle have a price of that day

#### Scenario: No look-ahead
- **WHEN** a signal is computed at a date D
- **THEN** only prices at or before D enter the return measurement

### Requirement: Signal metric
Each asset's signal value SHALL be its total return over the lookback months ending at the signal date,
measured on price series in base currency (adjusted closes including distributions and splits, converted like
every other price).

#### Scenario: 12-month momentum
- **WHEN** a signal is computed with a 12-month lookback
- **THEN** each asset's signal value is its price at the signal date divided by its price twelve months earlier, minus one, in base currency

### Requirement: Relative selection
The strategy SHALL hold the N candidates with the highest signal values, at equal weight (100 % when N is 1).
Ties SHALL be broken by the candidates' order in the definition. Candidates without a full lookback of prices
at the signal date MUST NOT compete at that signal.

#### Scenario: Winner takes all
- **WHEN** N is 1 and one candidate has the highest 12-month return
- **THEN** the strategy holds that candidate alone until the next signal

#### Scenario: Young candidate excluded
- **WHEN** a candidate's price history does not reach a full lookback back from the signal date
- **THEN** that candidate is ignored for that signal and the winner is chosen among the others

### Requirement: Absolute filter
When the definition has a filter and the test asset's lookback return does not exceed the hurdle asset's at a
signal date, the strategy SHALL hold the defensive asset alone for the following period. When the filter
passes, the relative selection decides.

#### Scenario: Filter fails
- **WHEN** the test asset's 12-month return is below the hurdle's at the signal date
- **THEN** the strategy holds the defensive asset at 100 % for the next period

#### Scenario: Filter passes
- **WHEN** the test asset's 12-month return exceeds the hurdle's at the signal date
- **THEN** the strategy holds the relative selection winner (or winners) as if no filter existed

### Requirement: Cash flows act on the current holding
Deposits and withdrawals SHALL be executed against the allocation in force on the flow's date: a deposit buys
the current holding, a withdrawal sells it pro rata. The position never goes negative; uncovered withdrawals
are reported like every other line's.

#### Scenario: Deposit mid-period
- **WHEN** a deposit arrives between two signal dates
- **THEN** it buys the asset(s) the strategy holds at that time, at that day's trade price

#### Scenario: Withdrawal beyond value
- **WHEN** a withdrawal exceeds the strategy line's value
- **THEN** only the available value is sold and the shortfall is reported for that line

### Requirement: Warm-up data
Signal measurement SHALL use prices from up to one lookback before the comparison window, fetched for that
purpose. The strategy's flows are invested according to the signal in force at each flow's date, so money is
never parked waiting for a first signal.

#### Scenario: First deposit inside the window
- **WHEN** the first deposit happens after enough price history exists
- **THEN** it buys the holding selected by the signal computed at the most recent signal date at or before the deposit

### Requirement: Data availability failures
Missing or stale prices on a signal date SHALL fail the strategy line with the same price-gap rules as mixes;
a strategy whose candidates have no usable prices at all SHALL report the same error state as an unpriced
benchmark line. Cached-series staleness SHALL be flagged like on other lines.

#### Scenario: Price gap at a signal date
- **WHEN** a needed price on or near a signal date is missing beyond the tolerated gap
- **THEN** the line reports the price error instead of a silent wrong result

### Requirement: Strategy identity and storage
A strategy SHALL be identified by its full parameter set (canonical, order-independent where order is not
semantic), stored among the benchmarks, and reloaded unchanged. Two definitions with the same parameters are
the same strategy. Entries of this kind MUST be skipped, not misread, by readers that do not know it.

#### Scenario: Duplicate definition
- **WHEN** the user adds a strategy whose canonical identity matches an existing one
- **THEN** it is treated as the same line and the duplicate is refused

#### Scenario: Round trip
- **WHEN** the app restarts after a strategy was saved
- **THEN** the strategy reappears with the same parameters and simulated results

### Requirement: Reporting parity
A strategy line SHALL report the same figures as every other line — gain difference, money-weighted return,
max drawdown and the key metrics of its time-weighted index — and appear in the same tables and charts.

#### Scenario: Comparable line
- **WHEN** the strategy is shown next to the portfolio and a static mix
- **THEN** every metric column is populated for it on the same basis as the other lines

### Requirement: Rule-builder UI with presets
The strategy dialog SHALL let the user build a definition from presets or from scratch, show a plain-language
sentence of the resulting rule, and validate as the user types. A preset only fills the form; the saved
strategy is an ordinary editable definition.

#### Scenario: Preset fills the form
- **WHEN** the user picks the "GEM (Antonacci)" preset
- **THEN** the form is filled with a 12-month signal, top 1, an absolute filter with hurdle and defensive asset and monthly cadence, and the sentence preview reflects it

#### Scenario: Edit after save
- **WHEN** the user opens a previously saved strategy
- **THEN** all its parameters are editable and the sentence updates live
