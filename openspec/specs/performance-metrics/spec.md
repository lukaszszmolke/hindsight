# performance-metrics Specification

## Purpose

Reports per-line return and risk metrics — annualized return, annual volatility, Sharpe ratio, and worst-drawdown duration and recovery — computed on each line's time-weighted index, so a comparison can be judged on how it grew and how badly it swung, not only on gain; and visualizes the deepest drawdown periods on the chart.

## Requirements

### Requirement: Annualized return per comparison line
The system SHALL report, for every comparison line, the annualized compounded return of that line's time-weighted index over the comparison window (365.25-day year convention), nominal.

#### Scenario: Multi-year window
- **WHEN** a line's time-weighted index spans several years
- **THEN** the reported annualized return equals the compounded yearly growth implied by the index's first and last levels and the elapsed days between them

#### Scenario: Sub-year window
- **WHEN** the comparison window is shorter than a year
- **THEN** the annualized return is still reported as the extrapolated compounded yearly growth over the elapsed days

### Requirement: Annual volatility per comparison line
The system SHALL report, for every comparison line, the annualized standard deviation of the daily returns of that line's time-weighted index, using the square-root-of-252 convention.

#### Scenario: Fluctuating line
- **WHEN** a line's index rises and falls over the window
- **THEN** the reported volatility reflects the dispersion of its consecutive-day returns, annualized

#### Scenario: Flat line
- **WHEN** a line's index never changes (for example a cash line)
- **THEN** the reported volatility is zero

### Requirement: Sharpe ratio per comparison line
The system SHALL report, for every comparison line, its annualized return divided by its annual volatility, with a risk-free rate fixed at 0% and no user-configurable rate.

#### Scenario: Normal computation
- **WHEN** a line has positive volatility
- **THEN** the reported Sharpe ratio is the annualized return over the annual volatility for that line

#### Scenario: Zero volatility
- **WHEN** a line's volatility is zero
- **THEN** the Sharpe ratio is reported as unavailable rather than as an infinite or maximal value

### Requirement: Drawdown duration and recovery
For every comparison line the worst-drawdown figure SHALL additionally report the calendar-day duration of that drawdown and the date the index recovered to its prior peak, or null when it has not recovered by the end of the window.

#### Scenario: Recovered drawdown
- **WHEN** the index falls below a prior peak and later reaches that peak again within the window
- **THEN** the figure reports the peak date, trough date, the recovery date and the duration in days from peak to recovery

#### Scenario: Unrecovered drawdown
- **WHEN** the worst drawdown is still open at the end of the window
- **THEN** the recovery date is null and the duration counts the days from the peak date to the end of the window

### Requirement: Metric availability follows index availability
When a line has no usable time-weighted index (for example the real portfolio's valuation history has gaps on booking days), the new metrics SHALL be reported as unavailable with a brief reason, consistent with the existing worst-drawdown handling for that line.

#### Scenario: Valuation gaps
- **WHEN** the real portfolio's time-weighted index cannot be built because valuation data is missing
- **THEN** its annualized return, volatility, Sharpe ratio and drawdown duration/recovery all show as unavailable, each with the same brief reason shown for the unavailable drawdown

#### Scenario: Degenerate window
- **WHEN** a line's index holds only its starting point because the window has no elapsed days
- **THEN** its annualized return, volatility and Sharpe ratio show as unavailable while its drawdown stays reported as none

### Requirement: Metrics presented per line in the result table
The four metrics SHALL be presented in the result table for every comparison line — the real portfolio and each alternative — in the user's selected language (English and German), in the portfolio's number and percent format.

#### Scenario: Side-by-side comparison
- **WHEN** the comparison shows the real portfolio and several benchmark lines
- **THEN** each metric row or column shows one value per line so the lines can be compared at a glance

### Requirement: Drawdown periods shaded on the chart
The comparison chart SHALL optionally shade, behind a toggle button, the five deepest drawdown periods of the line currently selected in the result table, as red date-range bands from each period's peak date to its recovery date or the end of the window.

#### Scenario: Shading enabled with drawdown periods
- **WHEN** the shading toggle is on and the selected line's time-weighted index has drawdown periods
- **THEN** the chart shades up to five date ranges, one per deepest drawdown period (peak → recovery, or → window end when unrecovered), with deeper periods shown more prominently

#### Scenario: Shading disabled
- **WHEN** the user turns the shading toggle off
- **THEN** no bands are drawn and the chart is otherwise unchanged

#### Scenario: No drawdown periods to shade
- **WHEN** the selected line has no drawdown periods or has no usable time-weighted index
- **THEN** the chart shows no bands, and the existing unavailable handling for that line is unchanged
