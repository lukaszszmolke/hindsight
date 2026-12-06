import { Button, Tooltip, TooltipContent, TooltipTrigger, cn } from '@wealthfolio/ui';
import { Activity } from 'lucide-react';
import { useTexts } from './i18n';

/** Chart control for the selected line's deepest drawdown-period bands. */
export function DrawdownBandsToggle({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  const { t } = useTexts();
  const label = enabled ? t('chart.hideDrawdownBands') : t('chart.showDrawdownBands');
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant={enabled ? 'default' : 'secondary'}
            size="icon-xs"
            className={cn('hindsight-compact-icon hindsight-bands-toggle rounded-full', !enabled && 'bg-secondary/50')}
            onClick={onToggle}
            aria-label={label}
            aria-pressed={enabled}
          />
        }
      >
        <Activity className="size-5" aria-hidden />
      </TooltipTrigger>
      <TooltipContent>
        <div className="space-y-1">
          <p>{label}</p>
          <p>{t('chart.drawdownBandsInfo')}</p>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
