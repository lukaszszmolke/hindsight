import { useIsMobile } from '@wealthfolio/ui';
import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DrawdownEpisode } from '../core/drawdown';
import type { Analysis } from '../model/analysis';
import type { Fmt } from '../model/format';
import { daysBetween } from '../core/dates';
import type { ExtendedRows } from './extended';
import { axisTicks } from './axis';
import { useTexts } from './i18n';
import { chartSeries, type ChartMode } from './chartSeries';
import { HistoryChartMarkerShape } from '../vendor/wealthfolio/history-chart-marker';
import { bookingMarkers, dayFromTime, timeOfDay } from './markers';
import { thinRows, type ChartRow } from './thin';
import { visibleDrawdownBands } from './drawdownBands';
import { clampWindow, dragWindow, panWindow, rangeFromRows, sameWindow, sliceRows, zoomWindow, type DayWindow } from './window';

export { NET_KEY, type ChartMode } from './chartSeries';

const DEPOSIT_COLOR = 'var(--success)';
const WITHDRAWAL_COLOR = 'var(--destructive)';
/** Points per line: about two pixels each, so years of daily values do not blur into a thick band. */
const LINE_POINTS = { desktop: 400, mobile: 150 };

/** Every computable row as a line in its badge colour (the host plots every added item); the selected line is
 * drawn last and thicker. Value mode merges cash with net deposits when equivalent; difference mode each gain
 * minus the real portfolio's, whose own line is then the zero line. */
export function ComparisonChart({
  a,
  fmt,
  colors,
  selected,
  markers,
  episodes,
  showBands = false,
  mode = 'value',
  growth = null,
}: {
  a: Analysis;
  fmt: Fmt;
  colors: Map<string, string>;
  selected: string;
  /** Wealthfolio activity markers on the selected line. */
  markers: boolean;
  /** Drawdown episodes of the currently selected line, from its full-resolution time-weighted index. */
  episodes: DrawdownEpisode[] | null;
  showBands?: boolean;
  mode?: ChartMode;
  growth?: ExtendedRows | null;
}) {
  const { t, language } = useTexts();
  const isMobile = useIsMobile();

  const series = useMemo(() => chartSeries(a.rows, colors, selected, mode, t), [a.rows, colors, selected, mode, t]);

  const chart = mode === 'growth' ? growth?.rows ?? [] : mode === 'difference' ? a.diffChart : a.chart;
  const available = useMemo(
    () => mode === 'growth' && growth ? { from: growth.from, to: growth.to } : rangeFromRows(a.chart) ?? { from: a.today, to: a.today },
    [mode, growth, a.chart, a.today],
  );
  const [visible, setVisible] = useState<DayWindow | null>(null);
  const visibleWindow = useMemo(() => clampWindow(visible ?? available, available), [visible, available]);
  const [selection, setSelection] = useState<DayWindow | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const hovered = useRef<string | null>(null);
  const gesture = useRef<{ kind: 'zoom' | 'pan'; start: string; last: string; window: DayWindow } | null>(null);
  const visibleRef = useRef(visibleWindow);
  visibleRef.current = visibleWindow;
  const visibleRows = useMemo(() => sliceRows(chart, visibleWindow), [chart, visibleWindow]);

  const dateFor = (label: string | number | undefined): string | null => {
    if (label === undefined) return null;
    const time = Number(label);
    if (!Number.isFinite(time)) return null;
    const day = dayFromTime(time);
    return Number.isFinite(Date.parse(`${day}T00:00:00Z`)) && day >= available.from && day <= available.to ? day : null;
  };
  const onChartMove = (state: { activeLabel?: string | number }): void => {
    const day = dateFor(state.activeLabel);
    hovered.current = day;
    const active = gesture.current;
    if (!active || !day) return;
    active.last = day;
    if (active.kind === 'zoom') setSelection({ from: day < active.start ? day : active.start, to: day > active.start ? day : active.start });
    else setVisible(panWindow(active.window, -daysBetween(active.start, day), available));
  };
  const onChartDown = (state: { activeLabel?: string | number }, event: SyntheticEvent): void => {
    const mouse = event.nativeEvent as MouseEvent;
    if (mouse.button !== 0) return;
    const day = dateFor(state.activeLabel);
    if (!day) return;
    gesture.current = { kind: mouse.shiftKey ? 'pan' : 'zoom', start: day, last: day, window: visibleWindow };
    if (!mouse.shiftKey) setSelection({ from: day, to: day });
  };
  useEffect(() => {
    const finish = (): void => {
      const active = gesture.current;
      if (!active) return;
      gesture.current = null;
      if (active.kind === 'zoom') {
        const next = dragWindow(active.start, active.last, available);
        if (next) setVisible(next);
      }
      setSelection(null);
    };
    window.addEventListener('mouseup', finish);
    return () => window.removeEventListener('mouseup', finish);
  }, [available]);
  useEffect(() => {
    const element = plot.current;
    if (!element) return;
    const onWheel = (event: WheelEvent): void => {
      const anchor = hovered.current;
      if (!anchor) return;
      const next = zoomWindow(visibleRef.current, anchor, event.deltaY > 0, available);
      if (sameWindow(next, visibleRef.current)) return;
      event.preventDefault();
      setVisible(next);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [available]);
  const data = useMemo(
    () => thinRows(
      visibleRows.map((p): ChartRow => ({ ...p, time: timeOfDay(String(p.date)) })),
      series.map((s) => s.key),
      isMobile ? LINE_POINTS.mobile : LINE_POINTS.desktop,
      (row) => Number(row.depCount ?? 0) > 0 || Number(row.wdCount ?? 0) > 0,
    ),
    [visibleRows, series, isMobile],
  );
  const points = useMemo(() => markers ? bookingMarkers(visibleRows, selected) : [], [visibleRows, selected, markers]);
  const bands = useMemo(() => visibleDrawdownBands(showBands, episodes, a.today), [showBands, episodes, a.today]);
  const dates = useMemo(() => visibleRows.map((p) => String(p.date)), [visibleRows]);
  const { ticks, label } = useMemo(() => axisTicks(dates, language), [dates, language]);
  const domain = useMemo<[number, number] | ['auto', 'auto']>(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const row of visibleRows) for (const item of series) {
      const value = row[item.key];
      if (typeof value !== 'number') continue;
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    if (mode === 'difference') {
      min = Math.min(min, 0);
      max = Math.max(max, 0);
    }
    if (!Number.isFinite(min) || !Number.isFinite(max)) return ['auto', 'auto'];
    return min === max ? [min - 1, max + 1] : [min, max];
  }, [visibleRows, series, mode]);
  const axis = { fontSize: 11, fill: 'var(--muted-foreground)' };
  // Legend in badge order (your portfolio, then the assets), the dashed reference last.
  const order = new Map(a.rows.map((r, i) => [r.key, i]));
  const legend = [...series].sort((x, y) => (order.get(x.key) ?? a.rows.length) - (order.get(y.key) ?? a.rows.length));

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div ref={plot} style={{ width: '100%', height: isMobile ? 280 : 380 }}>
        <ResponsiveContainer>
          <LineChart
            data={data}
            margin={{ top: 16, right: 16, bottom: 0, left: 0 }}
            onMouseMove={onChartMove}
            onMouseDown={onChartDown}
            onMouseLeave={() => { hovered.current = null; }}
          >
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis
              dataKey="time"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              ticks={ticks.map(timeOfDay)}
              tickFormatter={(value: number) => label(dayFromTime(value))}
              tick={axis}
              tickLine={false}
              axisLine={{ stroke: 'var(--border)' }}
              interval="preserveStartEnd"
              minTickGap={isMobile ? 16 : 8}
            />
            {/* Host Recharts 3.7: no explicit scale="linear" (loses nice ticks), whole-unit ticks to match the money
                format, and width="auto" (a fixed width clips long amounts). */}
            <YAxis
              domain={domain}
              padding={{ top: 16, bottom: 16 }}
              allowDecimals={false}
              tickFormatter={(v: number) => mode === 'growth' ? fmt.num1(v) : fmt.money(v)}
              tick={axis}
              tickLine={false}
              axisLine={false}
              width="auto"
            />
            {mode === 'difference' && <ReferenceLine y={0} stroke="var(--muted-foreground)" strokeDasharray="5 4" strokeOpacity={0.6} ifOverflow="extendDomain" />}
            {bands.map((band, i) => (
              <ReferenceArea
                key={`${band.start}:${band.end}:${i}`}
                x1={timeOfDay(band.start)}
                x2={timeOfDay(band.end)}
                fill="var(--destructive)"
                fillOpacity={band.opacity}
                stroke="none"
                ifOverflow="hidden"
              />
            ))}
            {selection && selection.from !== selection.to && (
              <ReferenceArea
                x1={timeOfDay(selection.from)}
                x2={timeOfDay(selection.to)}
                fill="var(--primary)"
                fillOpacity={0.18}
                stroke="var(--primary)"
                ifOverflow="hidden"
              />
            )}
            {/* filterNull off: a kept booking day without any line value still gets its tooltip. */}
            <Tooltip
              filterNull={false}
              cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
              content={({ active, payload, label: day }) => {
                if (!active || !payload?.length) return null;
                // The exact day, not the thinned line: every series' value from the untouched row.
                const pt = (payload[0].payload as { full: Record<string, number | undefined> }).full;
                const rows = series.map((s) => ({ ...s, value: pt[s.key] })).sort((x, y) => Number(y.value ?? -Infinity) - Number(x.value ?? -Infinity));
                return (
                  <div className="bg-popover text-popover-foreground rounded-md border px-3 py-2 text-xs shadow-md">
                    <div className="text-muted-foreground mb-1">{fmt.date(dayFromTime(Number(day)))}</div>
                    {markers && !!(pt.depCount || pt.wdCount) && (
                      <div className="mb-1 space-y-0.5 border-b pb-1">
                        {pt.depCount ? (
                          <div className="flex items-center gap-2">
                            <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: DEPOSIT_COLOR }} />
                            <span className="font-medium tabular-nums">{fmt.money(pt.depAmount ?? 0)}</span>
                            <span className="text-muted-foreground">{t('chart.deposit', { count: pt.depCount })}</span>
                          </div>
                        ) : null}
                        {pt.wdCount ? (
                          <div className="flex items-center gap-2">
                            <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: WITHDRAWAL_COLOR }} />
                            <span className="font-medium tabular-nums">{fmt.money(pt.wdAmount ?? 0)}</span>
                            <span className="text-muted-foreground">{t('chart.withdrawal', { count: pt.wdCount })}</span>
                          </div>
                        ) : null}
                      </div>
                    )}
                    <div className="space-y-1">
                      {rows.map((p) => (
                        <div key={p.key} className="flex items-center gap-2">
                          <span className="inline-block w-3 shrink-0" style={{ borderTop: `2px ${p.dash ? 'dashed' : 'solid'} ${p.color}` }} />
                          <span className="font-medium tabular-nums">
                            {typeof p.value !== 'number'
                              ? '–'
                              : mode === 'growth'
                                ? `${fmt.num1(p.value)} (${fmt.pctSigned(p.value / 100 - 1)})`
                                : mode === 'difference'
                                  ? fmt.moneySigned(p.value)
                                  : fmt.money(p.value)}
                          </span>
                          <span className="text-muted-foreground">{p.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }}
            />
            {series.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.name}
                stroke={s.color}
                strokeWidth={s.width}
                strokeDasharray={s.dash}
                strokeLinecap="round"
                dot={false}
                activeDot={{ r: 4, stroke: 'var(--card)', strokeWidth: 2 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
            {points.map((point) => (
              <ReferenceDot
                key={point.date}
                x={timeOfDay(point.date)}
                y={point.value}
                shape={(props) => <HistoryChartMarkerShape {...props} variant="activity" label={point.label} tone={point.tone} />}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="flex min-h-6 items-center justify-center gap-2 text-xs">
        <span className="text-muted-foreground">{t('chart.panHint')}</span>
        {!sameWindow(visibleWindow, available) && (
          <button
            type="button"
            onClick={() => setVisible(available)}
            className="text-primary rounded px-2 py-1 font-medium hover:bg-muted"
          >
            {t('chart.reset')}
          </button>
        )}
      </div>
      <ul className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs" aria-label={t('chart.legend')}>
        {legend.map((s) => (
          <li key={s.key} className="text-muted-foreground flex items-center gap-1.5">
            {s.dash ? (
              <span className="inline-block w-3 border-t-[1.5px] border-dashed" style={{ borderColor: s.color }} />
            ) : (
              <span className="inline-block size-2 rounded-[2px]" style={{ background: s.color }} />
            )}
            <span className={s.key === selected ? 'text-foreground font-medium' : undefined}>{s.name}</span>
          </li>
        ))}
        {markers && (
          <>
            <li className="text-muted-foreground flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-full" style={{ background: DEPOSIT_COLOR }} />
              {t('chart.deposits')}
            </li>
            <li className="text-muted-foreground flex items-center gap-1.5">
              <span className="inline-block size-2 rounded-full" style={{ background: WITHDRAWAL_COLOR }} />
              {t('chart.withdrawals')}
            </li>
          </>
        )}
      </ul>
    </div>
  );
}
