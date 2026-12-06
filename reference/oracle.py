"""Reference model (oracle) for the 'Hindsight' Wealthfolio addon.

Single-asset counterfactuals vs. the real portfolio, before taxes and fees, nominal and in
today's purchasing power (CPI of one country), with XIRR. The TypeScript core must reproduce
this model.

Input: JSON fixture on argv[1]; output: JSON results on stdout.
Fixture (all amounts in the base currency):
  {"today": "YYYY-MM-DD",
   "flows": [{"date": "YYYY-MM-DD", "amount": float}],    # + into the portfolio, - out of it
   "variants": [{"name": str, "kind": "asset"|"cash",
                 "points": [["YYYY-MM-DD", price], ...]}    # prices already in base currency
                | {"name": str, "kind": "mix",
                   "rebalance": "monthly"|"quarterly"|"yearly"|"threshold"|"none",
                   "band": float,                           # threshold only, percentage points (default 5)
                   "components": [{"weight": float, "points": [...]}, ...]}],
   "cpi": {"YYYY-MM": float} | null,                        # null: no real figures; gaps allowed
   "actual": {"value": float,                               # optional: the real portfolio
              "daily": [["YYYY-MM-DD", float], ...]},       # optional: its valuation on fully covered days
   "start": {"date": "YYYY-MM-DD", "value": float}}         # optional: window start (see below)

Model decisions (documented in the addon UI):
- Flows are netted per day first; a day that nets to zero has no flow.
- A deposit buys units at the price of its day or the next trading day (at most
  MAX_PRICE_GAP_DAYS later); a withdrawal sells units worth the amount. Without any later
  price (a flow on today's weekend, or today before the close) the last price on or before
  the flow day stands in, if it is at most MAX_PRICE_GAP_DAYS old.
- Before the first price of a series the money waits as cash (withdrawals reduce it); on the
  first price day all of it is bought at once (`uninvestedUntil`).
- A withdrawal larger than the variant's value sells everything; only the covered part counts
  as executed flow (`shortfall`, `shortfalls`). Gain and XIRR use the executed flows.
- The real portfolio uses its value from Wealthfolio and all flows.
- Window: `today` is the window end (flows and prices after it do not count). With `start`, the
  real portfolio's value at the end of the start day is an opening deposit on that day and every
  flow up to and including that day is dropped (it is inside that value). Every alternative buys
  with the opening amount at the last price on or before the start day (at most
  MAX_PRICE_GAP_DAYS old; the real value is a close of that day or before it, e.g. Friday's for a
  Saturday), else like any deposit. Without `start` the window begins with the first flow.
- Money-weighted return (XIRR): per year (365.25 days) if the window spans at least 365 days, else
  over the window itself (`mwrPeriodDays` = its length in days), as Wealthfolio's Performance page
  does; annualising a week would turn small moves into absurd rates.
- Real figures convert every executed flow with the CPI of the flow's month to the purchasing
  power of `today`'s month (the last published month stands in for later months, the previous published
  month for a month missing inside the series; `cpiFilled` lists such months used by a flow).
  A flow before the first CPI month: no real figures (`cpiError`).
- Mix (fixed weights): weights are normalised to sum 1. Events are processed in date order;
  on one day first component starts, then a rebalance, then the flows:
  - a deposit is split by the weights; a started component buys at its price for the day (the
    single-asset rules: opening price on the opening day, else trade price), a component before
    its first price keeps its share as cash (`uninvestedUntil`: latest such first price);
  - a withdrawal sells every component pro rata to its value at those prices (cash at face value);
    if it exceeds the total, everything is sold and the rest is a shortfall, as for one asset;
  - a component whose first price comes after the first flow starts on that day: its cash buys at
    its first price;
  - rebalances only happen on a common day: a day on which every component that has started has a
    price of that very day (else a purchase could still be pending at a later price). There all
    components are valued at the day's prices and reset to the weights (not started ones as cash).
  - "monthly", "quarterly", "yearly": for every period (calendar month, quarter, year) after the
    first flow's in which a component had started before its first day, on the first common day on
    or after that first day (each such component's first price in the period at most
    MAX_PRICE_GAP_DAYS after it, else prices_missing; not yet happened if after `today`).
  - "threshold": on every common day after the first flow, if any component's share differs from
    its weight by more than `band` percentage points (absolute, default DEFAULT_BAND; exactly the
    band does not trade). "none": never.
  - Value: units at each component's last price, plus cash; a component whose prices start after
    `today` makes the mix uncomputable (no_prices), as does any price error of a component.
- Maximum drawdown (`drawdown`, nominal) is measured on a time-weighted index, so deposits and
  withdrawals are neither gains nor losses:
  - An asset alternative's index is its price relative to the price the simulation first invests
    at (the opening price rule in a window, the trade price of the first deposit, or the first
    price after a late start), over every later price point up to `today`, starting on the day of
    that investment: a single asset's time-weighted return is its price return, whatever the
    simulated position holds.
  - Cash ("Not invested") never falls: max 0.
  - A mix's index is the strategy's: one unit deposited on the first deposit day (opening rule in a
    window) and run with the same rebalancing, valued on every price day of any component from the
    day all components bought (or on the entry day itself, level 1) up to `today`. It is the
    strategy's risk, not the simulated position's (deposits at target weights shift a drifted
    position slightly).
  - The real portfolio's index chains daily steps over `actual.daily` (only days on which every
    started account has its own valuation) between the window start (the opening value, or the
    first flow day) and `today` (`actual.value`; the caller only passes `daily` when both ends are
    fully covered as well), with Wealthfolio's convention: deposits at the
    start of the day, withdrawals at its end, both from the original bookings (not netted):
    r = (V_t + out_t - V_prev - in_t) / (V_prev + in_t). Before the chain starts, steps from a
    non-positive value are skipped; a base below MIN_RETURN_BASE pauses the index; a negative
    value or base after the start makes the drawdown unavailable (null), as does a booking on a
    day without a valuation point or a missing daily series.
  - On the index: running peak (a value at or above it, within a relative 1e-12, is a new peak),
    drawdown = index / peak - 1; `max` is the lowest drawdown, `peak` the date of the peak before
    it, `trough` the date of the lowest point. Recovery is the first day after the trough at the
    peak level; duration is calendar days peak to recovery, or peak to the last index day when
    unrecovered. Without any drawdown below -1e-12: max 0, all dates and duration null.
- Key metrics use the same time-weighted index: CAGR = `(last / first) ** (365.25 / days) - 1`;
  annual volatility is the population standard deviation of consecutive simple returns times
  `sqrt(252)`; annualized volatility at or below `1e-12` is zero to absorb floating-point noise.
  Sharpe is CAGR / volatility with a 0% risk-free rate (null at zero volatility).
  A single-point index has null CAGR and volatility; cash is explicitly 0 / 0 / null.
- The chart's drawdown bands use the five deepest non-overlapping episodes, peak through recovery
  (or the index end while open), ranked by drawdown depth.
"""

import bisect
import datetime as dt
import json
import math
import sys

D = dt.date.fromisoformat
MAX_PRICE_GAP_DAYS = 10  # holidays plus the odd missing quote
EPS = 1e-9
MIN_RETURN_BASE = 1.0  # Wealthfolio's: a smaller day base pauses the time-weighted index
PEAK_TOL = 1e-12
ZERO_VOLATILITY_TOL = 1e-12
NO_DRAWDOWN = {"max": 0.0, "peak": None, "trough": None, "duration": None, "recovery": None}


class PriceError(Exception):
    pass


class Series:
    def __init__(self, points):
        pts = sorted((D(d), float(p)) for d, p in points if p is not None)
        if not pts:
            raise PriceError("no_prices")
        self.d = [p[0] for p in pts]
        self.p = [p[1] for p in pts]

    def trade_price(self, day):
        """First price on or after `day`, at most MAX_PRICE_GAP_DAYS later. Without any later
        price, the last one on or before `day` if at most MAX_PRICE_GAP_DAYS old.

        Else PriceError."""
        i = bisect.bisect_left(self.d, day)
        if i >= len(self.d):
            if (day - self.d[-1]).days <= MAX_PRICE_GAP_DAYS:
                return self.p[-1]
            raise PriceError("prices_missing")
        if (self.d[i] - day).days > MAX_PRICE_GAP_DAYS:
            raise PriceError("prices_missing")
        return self.p[i]

    def opening_price(self, day):
        """Last price on or before `day` if at most MAX_PRICE_GAP_DAYS old, else None."""
        i = bisect.bisect_right(self.d, day) - 1
        if i < 0 or (day - self.d[i]).days > MAX_PRICE_GAP_DAYS:
            return None
        return self.p[i]

    def last(self, today):
        """Last price on or before `today`, at most MAX_PRICE_GAP_DAYS old."""
        i = bisect.bisect_right(self.d, today) - 1
        if i < 0 or (today - self.d[i]).days > MAX_PRICE_GAP_DAYS:
            raise PriceError("prices_stale")
        return self.p[i]


def window_flows(flows, today, start):
    """Flows inside the window (start, today], plus the opening deposit on the start day."""
    lo = start["date"] if start else None
    out = [f for f in flows if f["date"] <= today.isoformat() and (lo is None or f["date"] > lo)]
    if start and start["value"] > EPS:
        out.append({"date": lo, "amount": start["value"]})
    return out


def net_flows(flows):
    """Sum per day, sorted by date; days that net to zero are dropped."""
    by_day = {}
    for f in flows:
        by_day[f["date"]] = by_day.get(f["date"], 0.0) + f["amount"]
    return [(D(d), a) for d, a in sorted(by_day.items()) if abs(a) > EPS]


def simulate(flows, variant, today, opening_day=None):
    """-> (value, executed flows [(day, amount)], shortfalls [(day, amount)], uninvested_until)."""
    executed, shortfalls = [], []
    cash = 0.0
    units = 0.0

    def withdraw_cash(day, amount):
        nonlocal cash
        take = min(-amount, cash)
        cash -= take
        if take > EPS:
            executed.append((day, -take))
        if -amount - take > EPS:
            shortfalls.append((day, -amount - take))

    if variant["kind"] == "cash":
        for day, a in flows:
            if a > 0:
                cash += a
                executed.append((day, a))
            else:
                withdraw_cash(day, a)
        return cash, executed, shortfalls, None

    series = Series(variant["points"])
    first = series.d[0]
    if first > today:
        raise PriceError("no_prices")
    started = False
    uninvested_until = None

    def start():
        nonlocal started, units, cash
        started = True
        units += cash / series.p[0]
        cash = 0.0

    for day, a in flows:
        if not started and day >= first:
            start()
        if not started:
            uninvested_until = first.isoformat()
            if a > 0:
                cash += a
                executed.append((day, a))
            else:
                withdraw_cash(day, a)
            continue
        p = series.opening_price(day) if day == opening_day else None
        if p is None:
            p = series.trade_price(day)
        if a > 0:
            units += a / p
            executed.append((day, a))
        elif -a / p <= units * (1 + 1e-12):
            units = max(0.0, units + a / p)
            executed.append((day, a))
        else:
            covered = units * p
            units = 0.0
            if covered > EPS:
                executed.append((day, -covered))
            shortfalls.append((day, -a - covered))
    if not started:
        start()
    return units * series.last(today), executed, shortfalls, uninvested_until


def entry_index(series, flows, opening_day):
    """(index of the price the simulation first invests at, day of that investment); see `simulate`.
    The first deposit counts: a withdrawal before it buys nothing."""
    day = next((d for d, a in flows if a > 0), series.d[0])
    if day < series.d[0]:
        return 0, series.d[0]
    if day == opening_day and series.opening_price(day) is not None:
        return bisect.bisect_right(series.d, day) - 1, day
    i = bisect.bisect_left(series.d, day)
    return min(i, len(series.d) - 1), max(day, series.d[min(i, len(series.d) - 1)])


def asset_index(variant, flows, today, opening_day):
    """The index starts on the day of the first investment (a weekend opening keeps Friday's price as base)."""
    series = Series(variant["points"])
    i, day = entry_index(series, flows, opening_day)
    base = series.p[i]
    return [(day, 1.0)] + [(series.d[j], series.p[j] / base) for j in range(i + 1, len(series.d)) if series.d[j] <= today]


def actual_index(fx, today):
    """Time-weighted index of the real portfolio, or None (see the model notes)."""
    actual = fx["actual"]
    if actual.get("daily") is None:
        return None
    start = fx.get("start")
    lo = start["date"] if start else None
    raw = [f for f in fx["flows"] if f["date"] <= today.isoformat() and (lo is None or f["date"] > lo)]
    if not raw and not start:
        return None
    first = D(lo) if start else min(D(f["date"]) for f in raw)
    daily = sorted((D(d), float(v)) for d, v in actual["daily"])
    points = [(first, float(start["value"]))] if start else []
    points += [(d, v) for d, v in daily if (first < d if start else first <= d) and d < today]
    points.append((today, float(actual["value"])))
    inflow, outflow = {}, {}
    for f in raw:
        book = inflow if f["amount"] > 0 else outflow
        book[D(f["date"])] = book.get(D(f["date"]), 0.0) + abs(f["amount"])
    covered = {d for d, _ in points}
    if any(d not in covered for d in list(inflow) + list(outflow)):
        return None
    index, factor, started = [], 1.0, False
    for (d0, v0), (d1, v1) in zip(points, points[1:]):
        fin, fout = inflow.get(d1, 0.0), outflow.get(d1, 0.0)
        if not started:
            if v0 <= 0:
                continue
            started = True
            index.append((d0, 1.0))
        if v0 < 0 or v1 < 0:
            return None
        base = v0 + fin
        if base < 0:
            return None
        if base >= MIN_RETURN_BASE:
            factor *= 1 + (v1 + fout - v0 - fin) / base
        index.append((d1, factor))
    return index if started else None


def drawdown(index):
    """Maximum drawdown on an index [(day, level)], see the model notes."""
    if not index:
        return None
    peak, peak_day = index[0][1], index[0][0]
    worst, at_peak, at_peak_level, trough, recovery = 0.0, None, 0.0, None, None
    for day, level in index:
        if trough is not None and recovery is None and day > trough and level >= at_peak_level * (1 - PEAK_TOL):
            recovery = day
        if level >= peak * (1 - PEAK_TOL):
            peak, peak_day = max(peak, level), day
            continue
        dd = level / peak - 1
        if dd < worst:
            worst, at_peak, at_peak_level, trough, recovery = dd, peak_day, peak, day, None
    if trough is None:
        return dict(NO_DRAWDOWN)
    end_day = recovery if recovery is not None else index[-1][0]
    return {
        "max": worst,
        "peak": at_peak.isoformat(),
        "trough": trough.isoformat(),
        "duration": (end_day - at_peak).days,
        "recovery": recovery.isoformat() if recovery is not None else None,
    }


def top_drawdowns(index, limit=5):
    """Deepest non-overlapping drawdown episodes on an index, deepest first."""
    if not index or limit <= 0:
        return []
    episodes = []
    peak, peak_day = index[0][1], index[0][0]
    trough_level, trough_day, in_drawdown = peak, peak_day, False
    for day, level in index:
        if not in_drawdown:
            if level >= peak * (1 - PEAK_TOL):
                peak, peak_day = max(peak, level), day
                continue
            in_drawdown = True
            trough_level, trough_day = level, day
            continue
        if level < trough_level:
            trough_level, trough_day = level, day
        if level >= peak * (1 - PEAK_TOL):
            episodes.append({"depth": trough_level / peak - 1, "peak": peak_day.isoformat(),
                              "trough": trough_day.isoformat(), "recovery": day.isoformat()})
            in_drawdown = False
            peak, peak_day = max(peak, level), day
    if in_drawdown:
        episodes.append({"depth": trough_level / peak - 1, "peak": peak_day.isoformat(),
                          "trough": trough_day.isoformat(), "recovery": None})
    return sorted(episodes, key=lambda episode: episode["depth"])[:int(limit)]


def annualized_return(index):
    """CAGR over a 365.25-day year, or None for an unavailable/degenerate index."""
    if not index or len(index) < 2:
        return None
    days = (index[-1][0] - index[0][0]).days
    first, last = index[0][1], index[-1][1]
    if days <= 0 or first <= 0 or last <= 0:
        return None
    value = (last / first) ** (365.25 / days) - 1
    return value if math.isfinite(value) else None


def volatility(index):
    """Population standard deviation of consecutive simple returns, annualized by sqrt(252)."""
    if not index or len(index) < 2:
        return None
    returns = []
    for (_, previous), (_, current) in zip(index, index[1:]):
        if previous <= 0:
            return None
        value = current / previous - 1
        if not math.isfinite(value):
            return None
        returns.append(value)
    mean = sum(returns) / len(returns)
    variance = sum((value - mean) ** 2 for value in returns) / len(returns)
    annualized = math.sqrt(variance * 252)
    return 0.0 if annualized <= ZERO_VOLATILITY_TOL else annualized


def sharpe(cagr, annual_volatility):
    """Sharpe ratio with a zero risk-free rate; undefined for unavailable or zero volatility."""
    if cagr is None or annual_volatility is None or annual_volatility == 0:
        return None
    value = cagr / annual_volatility
    return value if math.isfinite(value) else None


def add_months_clamped(day, months):
    """Calendar date N months earlier, clamping to the last day of a shorter month."""
    index = day.year * 12 + day.month - 1 - months
    year, month0 = divmod(index, 12)
    month = month0 + 1
    last = (dt.date(year + (month == 12), month % 12 + 1, 1) - dt.timedelta(days=1)).day
    return dt.date(year, month, min(day.day, last))


def price_on_or_before(points, day):
    usable = [(D(d), float(p)) for d, p in points if p is not None and math.isfinite(float(p)) and float(p) > 0 and D(d) <= day]
    if not usable:
        return None
    date, value = max(usable, key=lambda p: p[0])
    return (date, value) if (day - date).days <= MAX_PRICE_GAP_DAYS else None


def lookback_return(points, day, months):
    start_day = add_months_clamped(day, months)
    start, end = price_on_or_before(points, start_day), price_on_or_before(points, day)
    first = min((D(d) for d, p in points if p is not None and math.isfinite(float(p)) and float(p) > 0), default=None)
    if start is None or end is None or first is None or first > start_day:
        return None
    return end[1] / start[1] - 1


def select_top(candidates, day, lookback_months, top):
    ranked = []
    for order, candidate in enumerate(candidates):
        value = lookback_return(candidate["points"], day, lookback_months)
        if value is not None:
            ranked.append((candidate["ticker"], value, order))
    ranked.sort(key=lambda item: (-item[1], item[2]))
    chosen = ranked[:max(0, top)]
    weight = 1 / len(chosen) if chosen else 0
    return [{"ticker": ticker, "weight": weight} for ticker, _, _ in chosen]


def rotation_target(strategy, day):
    filt = strategy.get("filter")
    if filt:
        test = lookback_return(filt["test"], day, strategy["lookbackMonths"])
        hurdle = lookback_return(filt["hurdle"], day, strategy["lookbackMonths"])
        if test is None or hurdle is None:
            return None
        if test <= hurdle:
            defensive = strategy.get("defensive")
            if defensive is None:
                return None
            return [{"ticker": defensive["ticker"], "weight": 1.0}]
    return select_top(strategy["candidates"], day, strategy["lookbackMonths"], strategy["top"])


def rotation_signals(strategy):
    candidates = strategy["candidates"]
    required = [c["points"] for c in candidates]
    filt = strategy.get("filter")
    if filt and filt["hurdle"] not in required:
        required.append(filt["hurdle"])
    days = sorted({D(d) for points in required for d, p in points if p is not None})
    periods = {}
    for day in days:
        common = True
        for points in required:
            started = [D(d) for d, p in points if p is not None and math.isfinite(float(p)) and float(p) > 0]
            if started and min(started) <= day and not any(D(d) == day and p is not None and float(p) > 0 for d, p in points):
                common = False
                break
        if not common:
            continue
        if strategy["cadence"] == "monthly":
            period = (day.year, day.month)
        else:
            period = (day.year, (day.month - 1) // 3)
        periods[period] = day
    out = []
    for day in periods.values():
        target = rotation_target(strategy, day)
        if target:
            out.append({"day": day, "target": target})
    return out


def mix_parts(variant):
    if variant["kind"] == "strategy":
        strategy = variant["strategy"]
        assets = [{"ticker": c["ticker"], "points": c["points"]} for c in strategy["candidates"]]
        defensive = strategy.get("defensive")
        if defensive and not any(a["ticker"].upper() == defensive["ticker"].upper() for a in assets):
            assets.append({"ticker": defensive["ticker"], "points": defensive["points"]})
        return [(Series(a["points"]), 0.0, a["ticker"]) for a in assets] + [(None, 1.0, "__strategy_cash__")]
    total = sum(float(c["weight"]) for c in variant["components"])
    return [(Series(c["points"]), float(c["weight"]) / total, None) for c in variant["components"]]


def mix_price(series, day, opening_day):
    """(price, price day) a mix component trades at on `day` (the single-asset rules)."""
    if series is None:
        return 1.0, day
    if day == opening_day and series.opening_price(day) is not None:
        return series.opening_price(day), day
    p = series.trade_price(day)
    i = bisect.bisect_left(series.d, day)
    return p, series.d[min(i, len(series.d) - 1)] if i < len(series.d) else day


# Calendar rules: months per period. Periods start on the 1st of a month whose index (Jan = 0) is a multiple of it.
REBALANCE_MONTHS = {"monthly": 1, "quarterly": 3, "yearly": 12}
# Threshold rule: default allowed drift of a component's share from its weight, in percentage points (absolute).
DEFAULT_BAND = 5
# A drift of exactly the band does not trade (shares are ratios of floats, so the comparison needs a tolerance).
BAND_TOL = 1e-9


def period_starts(first_flow, today, months):
    """First days of the periods after the one containing `first_flow`, up to `today`."""
    k = first_flow.year * 12 + (first_flow.month - 1) // months * months + months
    out = []
    while True:
        start = dt.date(k // 12, k % 12 + 1, 1)
        if start > today:
            return out
        out.append(start)
        k += months


def common_days(parts, today):
    """Days on which every component that has started (first price on or before the day) has a price of that very
    day. Only these can rebalance: a deposit buys each component at its next price, so on any other day a purchase
    could still be pending and its units would be revalued at an older price."""
    days = [set(s.d) if s else set() for s, _, _ in parts]
    return sorted(d for d in set().union(*days)
                  if d <= today and all(s is None or s.d[0] > d or d in ds for (s, _, _), ds in zip(parts, days)))


def rebalance_days(parts, first_flow, today, months):
    """Calendar rebalances: in each new period the first common day (see common_days) on or after its start, if a
    component had started before the period."""
    common = common_days(parts, today)
    out = []
    for start in period_starts(first_flow, today, months):
        held = False
        for s, _, _ in parts:
            if s is None:
                continue
            if s.d[0] >= start:
                continue
            held = True
            k = bisect.bisect_left(s.d, start)
            if k < len(s.d) and (s.d[k] - start).days > MAX_PRICE_GAP_DAYS:
                raise PriceError("prices_missing")
        k = bisect.bisect_left(common, start)
        if held and k < len(common) and common[k] not in out:
            out.append(common[k])
    return out


def check_days(parts, first_flow, today):
    """Threshold rule: every common day (see common_days) after the first flow is a check."""
    return [d for d in common_days(parts, today) if d > first_flow]


def simulate_mix(flows, variant, today, opening_day=None):
    """-> (value, executed, shortfalls, uninvested_until, history [(day, cash[], units[])])."""
    parts = mix_parts(variant)
    n = len(parts)
    if any(s is not None and s.d[0] > today for s, _, _ in parts):
        raise PriceError("no_prices")
    if not flows:
        return 0.0, [], [], None, []
    first_flow = flows[0][0]
    cash, units = [0.0] * n, [0.0] * n
    weights = [w for _, w, _ in parts]
    started = [s is None or s.d[0] <= first_flow for s, _, _ in parts]
    events = [(s.d[0], 0, i, None) for i, (s, _, _) in enumerate(parts) if s is not None and s.d[0] > first_flow]
    strategy_events = rotation_signals(variant["strategy"]) if variant["kind"] == "strategy" else []
    events += [(e["day"], 1, None, e["target"]) for e in strategy_events if e["day"] <= today]
    rule = variant.get("rebalance")
    band = float(variant.get("band", DEFAULT_BAND)) / 100
    if rule in REBALANCE_MONTHS:
        events += [(d, 1, None, None) for d in rebalance_days(parts, first_flow, today, REBALANCE_MONTHS[rule])]
    elif rule == "threshold":
        events += [(d, 1, None, None) for d in check_days(parts, first_flow, today)]
    events += [(d, 2, a, None) for d, a in flows]
    events.sort(key=lambda e: (e[0], e[1]))
    executed, shortfalls, history = [], [], []
    uninvested_until = None
    for day, order, data, target in events:
        if order == 0:
            s = parts[data][0]
            units[data] += cash[data] / s.p[0]
            cash[data] = 0.0
            started[data] = True
        elif order == 1:
            if target is not None:
                target_weights = {h["ticker"].upper(): h["weight"] for h in target}
                weights = [target_weights.get(ticker.upper(), 0.0) if ticker else 0.0 for _, _, ticker in parts]
            # A common day: every started component has a price of the day; cash of one without prices at face value.
            prices = [(parts[i][0].opening_price(day) if parts[i][0] else 1.0) if started[i] else None for i in range(n)]
            vals = []
            for i in range(n):
                if not started[i]:
                    vals.append(cash[i])
                elif units[i] <= EPS:
                    vals.append(0.0)
                elif prices[i] is None:
                    raise PriceError("prices_missing")
                else:
                    vals.append(units[i] * prices[i])
            total = sum(vals)
            if total <= EPS:
                continue
            if target is None and rule == "threshold" and max(abs(v / total - w) for v, w in zip(vals, weights)) <= band + BAND_TOL:
                continue
            for i, (_, _, _) in enumerate(parts):
                allocation = total * weights[i]
                if allocation <= EPS:
                    units[i], cash[i] = 0.0, 0.0
                elif started[i]:
                    if prices[i] is None:
                        raise PriceError("prices_missing")
                    units[i] = allocation / prices[i]
                else:
                    cash[i] = allocation
        elif data > 0:
            executed.append((day, data))
            for i, (s, _, ticker) in enumerate(parts):
                if started[i]:
                    if weights[i] > EPS:
                        units[i] += data * weights[i] / mix_price(s, day, opening_day)[0]
                        if s is None:
                            first_signal = next((event["day"].isoformat() for event in strategy_events if event["day"] > day), None)
                            if first_signal and (uninvested_until is None or first_signal < uninvested_until):
                                uninvested_until = first_signal
                else:
                    cash[i] += data * weights[i]
                    if s is None:
                        first_signal = next((event["day"].isoformat() for event in strategy_events if event["day"] > day), None)
                        if first_signal and (uninvested_until is None or first_signal < uninvested_until):
                            uninvested_until = first_signal
                    else:
                        first = s.d[0].isoformat()
                        uninvested_until = max(uninvested_until or first, first)
        else:
            vals = [cash[i] if not started[i] else 0.0 if variant["kind"] == "strategy" and units[i] <= EPS
                    else units[i] * mix_price(s, day, opening_day)[0]
                    for i, (s, _, _) in enumerate(parts)]
            total = sum(vals)
            if total > 0 and -data <= total * (1 + 1e-12):
                keep = max(0.0, 1 - (-data) / total)
                units = [u * keep for u in units]
                cash = [c * keep for c in cash]
                executed.append((day, data))
            else:
                units, cash = [0.0] * n, [0.0] * n
                if total > EPS:
                    executed.append((day, -total))
                shortfalls.append((day, -data - total))
        history.append((day, list(cash), list(units)))
    value = sum(units[i] * (s.last(today) if s else 1.0) for i, (s, _, _) in enumerate(parts) if units[i] > 0) + sum(cash)
    return value, executed, shortfalls, uninvested_until, history


def mix_value_on(parts, history, day):
    """Value of the latest state on or before `day`; None if a held component has no price then."""
    state = None
    for h in history:
        if h[0] > day:
            break
        state = h
    if state is None:
        return 0.0
    _, cash, units = state
    total = sum(cash)
    for (s, _, _), u in zip(parts, units):
        if u > 1e-12:
            p = s.opening_price(day) if s else 1.0
            if p is None:
                return None
            total += u * p
    return total


def mix_index(variant, flows, today, opening_day):
    parts = mix_parts(variant)
    entry = next((d for d, a in flows if a > 0), None)
    if entry is None:
        return None
    _, _, _, _, history = simulate_mix([(entry, 1.0)], variant, today, opening_day)
    bought = entry if variant["kind"] == "strategy" else max((mix_price(s, entry, opening_day)[1] for s, _, _ in parts if s is not None and s.d[0] <= entry), default=entry)
    days = sorted({d for s, _, _ in parts if s is not None for d in s.d if d > entry and bought <= d <= today})
    index = [(entry, 1.0)]
    for d in days:
        v = mix_value_on(parts, history, d)
        if v is not None:
            index.append((d, v))
    return index


# Search brackets, tried in order: the usual one first (so ordinary results never depend on the widening), then
# wider ones for returns beyond +1000 % or -99 % (e.g. a sharp move shortly after a large deposit, annualised).
XIRR_BRACKETS = [(-0.99, 10.0), (-0.999, 100.0), (-0.9999, 1000.0), (-0.9999, 10000.0)]


def xirr(cfs, unit=365.25):
    """Money-weighted return per `unit` days (default: per year); None without a sign change in any bracket."""
    t0 = min(d for d, _ in cfs)

    def npv(r):
        return sum(a / (1 + r) ** ((d - t0).days / unit) for d, a in cfs)

    for lo, hi in XIRR_BRACKETS:
        ends = npv(lo) * npv(hi)
        if not math.isfinite(ends) or ends > 0:
            continue
        for _ in range(200):
            m = (lo + hi) / 2
            if npv(lo) * npv(m) <= 0:
                hi = m
            else:
                lo = m
        return (lo + hi) / 2
    return None


def month_key(d):
    return f"{d.year}-{d.month:02d}"


def prev_month(k):
    y, m = int(k[:4]), int(k[5:7])
    return f"{y - 1}-12" if m == 1 else f"{y}-{m - 1:02d}"


def make_cpi(cpi, flows, today):
    """-> (cpi_now, cpi_at, filled) or None if a flow month lies before the first CPI month.

    cpi_now is the CPI of `today`'s month. Months after the last published one take its value,
    months missing inside the series the previous published one; `filled` lists the missing
    inside months that a flow or `today` falls into."""
    if not cpi:
        return None
    first_month, last_month = min(cpi), max(cpi)

    def cpi_at(d):
        k = month_key(d)
        if k > last_month:
            return cpi[last_month]
        if k < first_month:
            raise PriceError("inflation_missing")
        while k not in cpi:
            k = prev_month(k)
        return cpi[k]

    days = [d for d, _ in flows] + [today]
    try:
        for d in days:
            cpi_at(d)
    except PriceError:
        return None
    filled = sorted({month_key(d) for d in days if month_key(d) <= last_month} - set(cpi))
    return cpi_at(today), cpi_at, filled


def report(name, value, executed, shortfalls, uninvested_until, today, cpi, unit, dd, cagr, annual_volatility, sharpe_ratio):
    invested = sum(a for _, a in executed)
    cfs = [(d, -a) for d, a in executed]
    out = {
        "name": name,
        "invested": invested,
        "deposits": sum(a for _, a in executed if a > 0),
        "withdrawals": -sum(a for _, a in executed if a < 0),
        "value": value,
        "gain": value - invested,
        "irr": xirr(cfs + [(today, value)], unit),
        "gainReal": None,
        "irrReal": None,
        "shortfall": sum(a for _, a in shortfalls),
        "shortfalls": [{"date": d.isoformat(), "amount": a} for d, a in shortfalls],
        "uninvestedUntil": uninvested_until,
        "drawdown": dd,
        "cagr": cagr,
        "volatility": annual_volatility,
        "sharpe": sharpe_ratio,
    }
    if cpi is not None:
        cpi_now, cpi_at, _ = cpi
        real = [(d, a * cpi_now / cpi_at(d)) for d, a in cfs]
        out["gainReal"] = value + sum(a for _, a in real)
        out["irrReal"] = xirr(real + [(today, value)], unit)
    warnings = set()
    if out["shortfall"] > 0.005:
        warnings.add("withdrawal_uncovered")
    if uninvested_until is not None:
        warnings.add("late_start")
    out["warnings"] = sorted(warnings)
    return out


def run(fx):
    today = D(fx["today"])
    flows = net_flows(window_flows(fx["flows"], today, fx.get("start")))
    cpi = make_cpi(fx.get("cpi"), flows, today)
    span = (today - flows[0][0]).days if flows else 0
    unit = 365.25 if span >= 365 else max(span, 1)
    opening_day = D(fx["start"]["date"]) if fx.get("start") else None
    out = {
        "investedNominal": sum(a for _, a in flows),
        "investedReal": None,
        "cpiError": None,
        "cpiFilled": [],
        "mwrPeriodDays": None if span >= 365 else max(span, 1),
        "variants": [],
    }
    if fx.get("cpi") and cpi is None:
        out["cpiError"] = "inflation_missing"
    if cpi is not None:
        cpi_now, cpi_at, out["cpiFilled"] = cpi
        out["investedReal"] = sum(a * cpi_now / cpi_at(d) for d, a in flows)
    for v in fx["variants"]:
        try:
            if v["kind"] in ("mix", "strategy"):
                value, executed, shortfalls, until, _ = simulate_mix(flows, v, today, opening_day)
                index = mix_index(v, flows, today, opening_day)
            else:
                value, executed, shortfalls, until = simulate(flows, v, today, opening_day)
                index = None if v["kind"] == "cash" else asset_index(v, flows, today, opening_day)
        except PriceError as e:
            out["variants"].append({"name": v["name"], "error": str(e)})
            continue
        if v["kind"] == "cash":
            dd = dict(NO_DRAWDOWN)
            cagr, annual_volatility, sharpe_ratio = 0.0, 0.0, None
        else:
            dd = drawdown(index)
            cagr = annualized_return(index)
            annual_volatility = volatility(index)
            sharpe_ratio = sharpe(cagr, annual_volatility)
        out["variants"].append(report(v["name"], value, executed, shortfalls, until, today, cpi, unit, dd,
                                      cagr, annual_volatility, sharpe_ratio))
    if "actual" in fx:
        index = actual_index(fx, today)
        dd = drawdown(index)
        cagr = annualized_return(index)
        annual_volatility = volatility(index)
        out["actual"] = report("actual", fx["actual"]["value"], flows, [], None, today, cpi, unit, dd,
                               cagr, annual_volatility, sharpe(cagr, annual_volatility))
    return out


if __name__ == "__main__":
    with open(sys.argv[1]) as fh:
        print(json.dumps(run(json.load(fh)), indent=1))
