# Spec Delta

## Purpose

Lets the user explore the comparison chart over time — zooming, panning and drag-selecting the visible window, and judging comparison lines before the portfolio's first cash flow as flow-free growth of 100 — so long-run candidates can be evaluated and short swings inspected.

## ADDED Requirements

### Requirement: Wheel zoom around the cursor
The comparison chart SHALL zoom its time axis in and out under the mouse wheel, keeping the date under the cursor fixed. Zooming MUST clamp to the available range: never narrower than a few days, never wider than the full available range.

#### Scenario: Zoom in at the cursor
- **WHEN** the chart shows the full range and the user scrolls to zoom in with the cursor over a date
- **THEN** the visible window narrows while keeping the cursor's date in place, and the plot fills with the surrounding days

#### Scenario: Zoom out clamps at the full range
- **WHEN** the user zooms out near the start of the available range
- **THEN** the visible window stops at the full available range and does not move further

### Requirement: Drag-select zoom
Dragging across the plot area SHALL select a date range and zoom the visible window to exactly that range. A drag spanning less than a minimal zoomable period MUST leave the window unchanged.

#### Scenario: Drag across a period
- **WHEN** the user presses in the plot area, drags across a stretch of days and releases
- **THEN** the visible window becomes exactly the selected period and both axes rescale to it

#### Scenario: Too-narrow selection
- **WHEN** the drag spans only one or two days
- **THEN** the window is unchanged and no degenerate single-day view appears

### Requirement: Panning the visible window
The system SHALL let the user shift the visible window over the available range without changing its span, clamped at both ends of the available range.

#### Scenario: Pan a zoomed window
- **WHEN** the window is zoomed and the user drags the plot area with the pan gesture
- **THEN** the window shifts by the dragged distance, keeps its span, and stops at the ends of the available range

### Requirement: Reset to the full range
While the visible window differs from the full available range, the chart SHALL show a reset control; activating it restores the full available range.

#### Scenario: Reset after zooming
- **WHEN** the user has zoomed or panned and activates the reset control
- **THEN** the visible window returns to the full available range and the reset control disappears

### Requirement: Value axis and ticks follow the visible window
The chart's time ticks and value axis SHALL describe only the visible window: tick labels cover the visible period at its own granularity and the value domain is computed from the values visible in it.

#### Scenario: Zoomed into a swing
- **WHEN** the window is zoomed into a period where the lines stay within a narrow band
- **THEN** the value axis scales to that band and the time ticks show dates within the visible period only

### Requirement: Chart navigation does not change the analysis
Zooming, panning, drag-selecting and resetting SHALL change only the chart's visible window. The analysis window, the headline metrics, the result table and the date-range selector MUST NOT change.

#### Scenario: Metrics while zoomed
- **WHEN** the user zooms into three months of a multi-year analysis window
- **THEN** the RETURN and CAPITAL figures, the result table and the date-range selector still describe the unchanged analysis window

### Requirement: Growth view of comparison lines
The chart SHALL offer a third view alongside Value and Difference in which every comparison line shows flow-free growth of 100 from its own first available day — no cash flows applied — and the base does not change while navigating. A line whose growth cannot be computed shows as unavailable with a brief reason.

#### Scenario: Comparing candidates over a long period
- **WHEN** the user switches to the growth view and zooms out
- **THEN** each line starts at 100 on its first available day and shows its cumulative growth from there

#### Scenario: Base stays stable while navigating
- **WHEN** the user zooms or pans within the growth view
- **THEN** each line keeps the same base day and the same values; only the visible window changes

#### Scenario: Portfolio line starts at its first cash flow
- **WHEN** the growth view covers a period longer than the portfolio's history
- **THEN** the real portfolio's line is absent before its first cash flow and starts at 100 on that day

### Requirement: History before the first cash flow
The chart's available range SHALL extend before the portfolio's first cash flow, back to the start of the loaded price history (up to 15 years), and all navigation interactions SHALL work over it. In the Value and Difference views the lines keep their current cash-flow-driven meaning and do not extend before the first cash flow.

#### Scenario: Growth view before the portfolio existed
- **WHEN** the user opens the growth view and zooms out to the extended range
- **THEN** benchmark, mix and strategy lines show their growth over the pre-portfolio years

#### Scenario: Value view unchanged
- **WHEN** the user zooms the Value view
- **THEN** the lines show exactly the same cash-flow-driven values as before this change

#### Scenario: Analysis range starting before the first cash flow
- **WHEN** the user selects a custom range whose start precedes the portfolio's first cash flow
- **THEN** the chart's available range starts at that date (clamped to loaded data) while the headline metrics and result table stay computed from the first cash flow as before

### Requirement: Price history loaded from a longer horizon
The system SHALL load comparison price history from up to 15 years before the analysis end — clamped to what the data source provides — instead of only from the first cash flow, and a strategy's history MUST be valid back to the extended start (its lookback data precedes every point shown).

#### Scenario: Long history for a young portfolio
- **WHEN** the portfolio's first cash flow is recent but the data source has 15 years of prices for the chosen ETF
- **THEN** the growth view can display that ETF's line over those 15 years

#### Scenario: Data source shorter than the horizon
- **WHEN** the data source has prices only for the last three years
- **THEN** the available range starts at the first day with data and navigation clamps there

#### Scenario: Strategy growth before the portfolio
- **WHEN** the growth view shows a rotation strategy over pre-portfolio years
- **THEN** its line reflects the strategy's own signal schedule over that period, with lookback data available from its first shown day
