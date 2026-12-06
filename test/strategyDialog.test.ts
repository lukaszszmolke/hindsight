import { describe, expect, it } from 'vitest';
import { strategyFormState, strategyHintKey, strategyPresetState, strategyPreviewText, type StrategyFormState } from '../src/ui/StrategyDialog';

const valid: StrategyFormState = {
  candidates: [{ name: 'Asset A', ticker: 'A' }, { name: 'Asset B', ticker: 'B' }],
  lookbackMonths: '12',
  top: '1',
  filter: true,
  test: 'A',
  hurdle: { name: 'Hurdle', ticker: 'H' },
  defensive: { name: 'Defensive', ticker: 'D' },
  cadence: 'monthly',
};

describe('strategy dialog helpers', () => {
  it('shows targeted live hints for candidate and filter validation', () => {
    expect(strategyHintKey({ ...valid, candidates: [{ name: '', ticker: '' }, valid.candidates[1]] })).toBe('strategy.hintCandidates');
    expect(strategyHintKey({ ...valid, candidates: [{ name: 'A', ticker: 'A' }, { name: 'Again', ticker: ' a ' }] })).toBe('strategy.hintDuplicateTicker');
    expect(strategyHintKey({ ...valid, top: '3' })).toBe('strategy.hintTop');
    expect(strategyHintKey({ ...valid, defensive: { name: '', ticker: '' } })).toBe('strategy.hintDefensive');
    expect(strategyHintKey(valid, true)).toBe('strategy.hintDuplicate');
    expect(strategyHintKey(valid)).toBeNull();
  });

  it('builds the plain-language preview from the same parameters that are saved', () => {
    const definition = {
      candidates: valid.candidates,
      lookbackMonths: 12,
      top: 1,
      filter: { test: 'A', hurdle: 'H' },
      defensive: valid.defensive,
      cadence: 'monthly' as const,
    };
    const translate = (key: string, values: Record<string, string | number> = {}): string => {
      if (key === 'strategy.cadence_monthly') return 'Monthly';
      if (key === 'strategy.previewFilter') return `; if ${values.test} does not beat ${values.hurdle}, hold ${values.defensive}`;
      if (key === 'strategy.preview') return `${values.cadence}: hold the top ${values.top} of ${values.candidates} by ${values.lookbackMonths}-month return${values.filter}.`;
      return 'Choose valid parameters.';
    };
    expect(strategyPreviewText(definition, translate)).toBe('Monthly: hold the top 1 of A, B by 12-month return; if A does not beat H, hold D.');
  });

  it('prefills the GEM preset with a 12-month top-1 monthly filter rule', () => {
    const preset = strategyPresetState('gem');
    expect(preset).toMatchObject({
      lookbackMonths: '12',
      top: '1',
      filter: true,
      test: 'SPY',
      hurdle: { ticker: 'BIL' },
      defensive: { ticker: 'BIL' },
      cadence: 'monthly',
    });
    expect(preset?.candidates.map((candidate) => candidate.ticker)).toEqual(['SPY', 'VEU']);
  });

  it('restores every saved strategy parameter for editing', () => {
    const restored = strategyFormState({
      candidates: [{ name: 'World', ticker: 'URTH' }, { name: 'Bonds', ticker: 'AGG' }],
      lookbackMonths: 6,
      top: 2,
      filter: { test: 'URTH', hurdle: 'SHY' },
      defensive: { name: 'Short Treasuries', ticker: 'SHY' },
      cadence: 'quarterly',
    });
    expect(restored).toMatchObject({ lookbackMonths: '6', top: '2', test: 'URTH', hurdle: { ticker: 'SHY' }, defensive: { ticker: 'SHY' }, cadence: 'quarterly', filter: true });
  });
});
