import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ResponsiveSelect,
  useIsMobile,
} from '@wealthfolio/ui';
import { ChevronDown, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { StrategyCadence, StrategyDefinition } from '../core/types';
import { strategyIdentity, validStrategy, type BenchmarkDef } from '../model/settings';
import { PickerCommand } from './BenchmarkPicker';
import { useTexts } from './i18n';
import { DIALOG } from './styles';

interface AssetRow {
  name: string;
  ticker: string;
}

export interface StrategyFormState {
  candidates: AssetRow[];
  lookbackMonths: string;
  top: string;
  filter: boolean;
  test: string;
  hurdle: AssetRow;
  defensive: AssetRow;
  cadence: StrategyCadence;
}

const EMPTY_ASSET: AssetRow = { name: '', ticker: '' };
const INITIAL: StrategyFormState = {
  candidates: [{ ...EMPTY_ASSET }, { ...EMPTY_ASSET }],
  lookbackMonths: '12',
  top: '1',
  filter: false,
  test: '',
  hurdle: { ...EMPTY_ASSET },
  defensive: { ...EMPTY_ASSET },
  cadence: 'monthly',
};

export const STRATEGY_PRESETS: { id: string; name: string; state: StrategyFormState }[] = [
  {
    id: 'gem',
    name: 'GEM (Antonacci)',
    state: {
      candidates: [{ name: 'S&P 500', ticker: 'SPY' }, { name: 'All-World ex-US', ticker: 'VEU' }],
      lookbackMonths: '12', top: '1', filter: true, test: 'SPY',
      hurdle: { name: '1–3 Month Treasury Bill ETF', ticker: 'BIL' },
      defensive: { name: '1–3 Month Treasury Bill ETF', ticker: 'BIL' }, cadence: 'monthly',
    },
  },
  {
    id: 'top1-12m',
    name: 'Top-1 12M',
    state: {
      candidates: [{ name: 'S&P 500', ticker: 'SPY' }, { name: 'MSCI World', ticker: 'URTH' }, { name: 'Gold', ticker: 'GLD' }],
      lookbackMonths: '12', top: '1', filter: false, test: '', hurdle: { ...EMPTY_ASSET }, defensive: { ...EMPTY_ASSET }, cadence: 'monthly',
    },
  },
];

export function strategyPresetState(id: string): StrategyFormState | null {
  const preset = STRATEGY_PRESETS.find((item) => item.id === id);
  return preset ? { ...preset.state, candidates: preset.state.candidates.map((candidate) => ({ ...candidate })), hurdle: { ...preset.state.hurdle }, defensive: { ...preset.state.defensive } } : null;
}

export function strategyFormState(strategy: StrategyDefinition): StrategyFormState {
  return {
    candidates: strategy.candidates.map((candidate) => ({ ...candidate })),
    lookbackMonths: String(strategy.lookbackMonths),
    top: String(strategy.top),
    filter: Boolean(strategy.filter),
    test: strategy.filter?.test ?? '',
    hurdle: strategy.filter ? { name: strategy.filter.hurdle, ticker: strategy.filter.hurdle } : { ...EMPTY_ASSET },
    defensive: strategy.defensive ? { ...strategy.defensive } : { ...EMPTY_ASSET },
    cadence: strategy.cadence,
  };
}

function definitionFor(state: StrategyFormState): StrategyDefinition | null {
  const candidates = state.candidates.map((row) => ({ ...row }));
  const raw = {
    candidates,
    lookbackMonths: Number(state.lookbackMonths),
    top: Number(state.top),
    cadence: state.cadence,
    ...(state.filter ? {
      filter: { test: state.test, hurdle: state.hurdle.ticker },
      defensive: state.defensive,
    } : {}),
  };
  return validStrategy(raw);
}

/** Pure validation hint key used by the dialog and its tests. */
export function strategyHintKey(state: StrategyFormState, duplicate = false): string | null {
  if (state.candidates.length < 2 || state.candidates.some((row) => !row.ticker.trim())) return 'strategy.hintCandidates';
  const candidateTickers = state.candidates.map((row) => row.ticker.trim().toUpperCase());
  if (new Set(candidateTickers).size !== candidateTickers.length) return 'strategy.hintDuplicateTicker';
  if (!Number.isSafeInteger(Number(state.lookbackMonths)) || Number(state.lookbackMonths) < 1) return 'strategy.hintLookback';
  if (!Number.isSafeInteger(Number(state.top)) || Number(state.top) < 1 || Number(state.top) > state.candidates.length) return 'strategy.hintTop';
  if (state.filter) {
    if (!candidateTickers.includes(state.test.trim().toUpperCase())) return 'strategy.hintTest';
    if (!state.hurdle.ticker.trim()) return 'strategy.hintHurdle';
    if (!state.defensive.ticker.trim()) return 'strategy.hintDefensive';
  }
  if (duplicate) return 'strategy.hintDuplicate';
  return definitionFor(state) ? null : 'strategy.hintInvalid';
}

/** Human-readable translated preview of the exact declarative parameters that will be saved. */
export function strategyPreviewText(
  definition: StrategyDefinition | null,
  translate: (key: string, values?: Record<string, string | number>) => string,
): string {
  if (!definition) return translate('strategy.previewIncomplete');
  const filter = definition.filter && definition.defensive
    ? translate('strategy.previewFilter', {
        test: definition.filter.test,
        hurdle: definition.filter.hurdle,
        defensive: definition.defensive.ticker,
      })
    : '';
  return translate('strategy.preview', {
    candidates: definition.candidates.map((candidate) => candidate.ticker).join(', '),
    top: definition.top,
    lookbackMonths: definition.lookbackMonths,
    cadence: translate(`strategy.cadence_${definition.cadence}`),
    filter,
  });
}

function AssetField({ value, others, onPick, label }: {
  value: AssetRow;
  others: AssetRow[];
  onPick: (asset: AssetRow) => void;
  label: string;
}) {
  const { t } = useTexts();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const existing: BenchmarkDef[] = others.filter((asset) => asset.ticker).map((asset) => ({ ...asset, kind: 'asset' }));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="outline" size="sm" aria-label={label} className="h-input-height min-w-0 flex-1 justify-between gap-2 px-3 font-normal" />}>
        <span className="flex min-w-0 items-baseline gap-2">
          {value.ticker ? <><span className="truncate">{value.name}</span><span className="text-muted-foreground shrink-0 text-xs">{value.ticker}</span></> : <span className="text-muted-foreground">{t('strategy.chooseAsset')}</span>}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
      </PopoverTrigger>
      <PopoverContent className="w-87.5 max-w-[calc(100vw-2rem)] p-0" align="start">
        {open && <PickerCommand existing={existing} mobile={isMobile} assetsOnly onPick={(benchmark) => { onPick({ name: benchmark.name, ticker: benchmark.ticker }); setOpen(false); }} />}
      </PopoverContent>
    </Popover>
  );
}

export function StrategyDialog({
  open,
  onOpenChange,
  existing,
  onAdd,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existing: BenchmarkDef[];
  onAdd: (benchmark: BenchmarkDef) => void;
  initial?: BenchmarkDef | null;
}) {
  const { t } = useTexts();
  const [state, setState] = useState<StrategyFormState>(() => ({ ...INITIAL, candidates: INITIAL.candidates.map((row) => ({ ...row })) }));
  const [name, setName] = useState('');
  const [preset, setPreset] = useState('custom');
  const set = (patch: Partial<StrategyFormState>): void => { setPreset('custom'); setState((current) => ({ ...current, ...patch })); };
  const setCandidate = (index: number, asset: AssetRow): void =>
    set({ candidates: state.candidates.map((row, i) => i === index ? asset : row) });
  const definition = definitionFor(state);
  const identity = definition ? strategyIdentity(definition) : null;
  const duplicate = identity !== null && existing.some((benchmark) => benchmark.kind === 'strategy' && benchmark.ticker === identity && benchmark.ticker !== initial?.ticker);
  const hint = strategyHintKey(state, duplicate);
  const suggested = state.candidates.filter((candidate) => candidate.ticker).map((candidate) => candidate.ticker.toUpperCase()).join(' / ');
  const reset = (): void => { setState({ ...INITIAL, candidates: INITIAL.candidates.map((row) => ({ ...row })) }); setName(''); setPreset('custom'); };
  useEffect(() => {
    if (!open) return;
    if (initial?.strategy) {
      setState(strategyFormState(initial.strategy));
      setName(initial.name);
      setPreset('custom');
    } else if (!initial) reset();
  }, [open, initial]);
  const add = (): void => {
    if (!definition || !identity || hint) return;
    onAdd({ name: name.trim() || suggested, ticker: identity, kind: 'strategy', strategy: definition });
    onOpenChange(false);
    reset();
  };
  return (
    <Dialog open={open} onOpenChange={(value: boolean) => { onOpenChange(value); if (!value) reset(); }} useIsMobile={useIsMobile}>
      <DialogContent
        {...DIALOG}
        style={{ maxHeight: 'min(85vh, calc(100dvh - 2rem))', overflowY: 'auto', overscrollBehavior: 'contain' }}
      >
        <DialogHeader className="text-start">
          <DialogTitle>{t(initial ? 'strategy.editTitle' : 'strategy.title')}</DialogTitle>
          <DialogDescription className="text-start">{t('strategy.description')}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm">{t('strategy.preset')}</span>
          <ResponsiveSelect aria-label={t('strategy.preset')} sheetTitle={t('strategy.preset')} value={preset} onValueChange={(value: string) => {
            const preset = strategyPresetState(value);
            setPreset(value);
            if (preset) setState(preset);
          }} options={[{ value: 'custom', label: t('strategy.custom') }, ...STRATEGY_PRESETS.map((preset) => ({ value: preset.id, label: preset.name }))]} triggerClassName="w-56" useIsMobile={useIsMobile} />
        </div>
        <div className="space-y-2">
          <div className="text-sm font-medium">{t('strategy.candidates')}</div>
          {state.candidates.map((candidate, index) => (
            <div key={index} className="flex items-center gap-2">
              <AssetField value={candidate} others={state.candidates.filter((_, i) => i !== index)} label={t('strategy.candidate', { number: index + 1 })} onPick={(asset) => setCandidate(index, asset)} />
              <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" disabled={state.candidates.length <= 2} aria-label={t('strategy.removeCandidate')} onClick={() => set({ candidates: state.candidates.filter((_, i) => i !== index) })}><X className="h-4 w-4" /></Button>
            </div>
          ))}
          <Button variant="ghost" size="sm" className="h-8 gap-1 px-2" onClick={() => set({ candidates: [...state.candidates, { ...EMPTY_ASSET }] })}><Plus className="h-4 w-4" />{t('strategy.addCandidate')}</Button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-sm">{t('strategy.lookback')}
            <div className="relative"><Input inputMode="numeric" aria-label={t('strategy.lookback')} value={state.lookbackMonths} onChange={(event: React.ChangeEvent<HTMLInputElement>) => set({ lookbackMonths: event.target.value })} className="pe-14 text-end tabular-nums" /><span className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs">{t('strategy.months')}</span></div>
          </label>
          <label className="space-y-1 text-sm">{t('strategy.top')}
            <Input inputMode="numeric" aria-label={t('strategy.top')} value={state.top} onChange={(event: React.ChangeEvent<HTMLInputElement>) => set({ top: event.target.value })} />
          </label>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm">{t('strategy.cadence')}</span>
          <ResponsiveSelect aria-label={t('strategy.cadence')} sheetTitle={t('strategy.cadence')} value={state.cadence} onValueChange={(value: string) => set({ cadence: value as StrategyCadence })} options={(['monthly', 'quarterly'] as const).map((value) => ({ value, label: t(`strategy.cadence_${value}`) }))} triggerClassName="w-44" useIsMobile={useIsMobile} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={state.filter} onChange={(event) => set({ filter: event.target.checked, test: event.target.checked ? state.test || state.candidates.find((candidate) => candidate.ticker)?.ticker || '' : state.test })} />
          {t('strategy.useFilter')}
        </label>
        {state.filter && <div className="space-y-2 rounded-md border p-3">
          <label className="flex items-center justify-between gap-2 text-sm">{t('strategy.testAsset')}
            <ResponsiveSelect aria-label={t('strategy.testAsset')} sheetTitle={t('strategy.testAsset')} value={state.test || state.candidates.find((candidate) => candidate.ticker)?.ticker || ''} onValueChange={(value: string) => set({ test: value })} options={state.candidates.filter((candidate) => candidate.ticker).map((candidate) => ({ value: candidate.ticker, label: candidate.ticker }))} triggerClassName="w-44" useIsMobile={useIsMobile} />
          </label>
          <div className="flex items-center gap-2"><span className="text-muted-foreground w-28 shrink-0 text-sm">{t('strategy.hurdle')}</span><AssetField value={state.hurdle} others={state.candidates} label={t('strategy.hurdle')} onPick={(hurdle) => set({ hurdle })} /></div>
          <div className="flex items-center gap-2"><span className="text-muted-foreground w-28 shrink-0 text-sm">{t('strategy.defensive')}</span><AssetField value={state.defensive} others={state.candidates.filter((candidate) => candidate.ticker !== state.hurdle.ticker)} label={t('strategy.defensive')} onPick={(defensive) => set({ defensive })} /></div>
        </div>}
        <Input aria-label={t('strategy.name')} placeholder={suggested || t('strategy.name')} value={name} onChange={(event: React.ChangeEvent<HTMLInputElement>) => setName(event.target.value)} />
        <div className="rounded-md bg-muted/40 px-3 py-2 text-sm" aria-live="polite">{strategyPreviewText(definition, (key, values) => t(key, values))}</div>
        <DialogFooter className="flex-row items-center justify-end gap-3">
          {hint && <span className="text-muted-foreground me-auto text-xs">{t(hint)}</span>}
          <Button size="sm" disabled={!definition || !identity || Boolean(hint)} onClick={add}>{t(initial ? 'strategy.save' : 'strategy.add')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
