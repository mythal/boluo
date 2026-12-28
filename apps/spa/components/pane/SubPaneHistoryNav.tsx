import ChevronLeft from '@boluo/icons/ChevronLeft';
import ChevronRight from '@boluo/icons/ChevronRight';
import Icon from '@boluo/ui/Icon';
import type { FC } from 'react';
import { useIntl } from 'react-intl';
import { PaneTooltip } from './PaneTooltip';

interface Props {
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
}

export const SubPaneHistoryNav: FC<Props> = ({ canBack, canForward, onBack, onForward }) => {
  const intl = useIntl();
  const prevLabel = intl.formatMessage({ defaultMessage: 'Previous Secondary Pane' });
  const nextLabel = intl.formatMessage({ defaultMessage: 'Next Secondary Pane' });

  return (
    <div className="SubPaneHistoryNav border-border-default bg-surface-canvas h-pane-header-control flex shrink-0 items-stretch overflow-hidden rounded border">
      <PaneTooltip label={prevLabel} disabled={!canBack}>
        <button
          type="button"
          disabled={!canBack}
          onClick={onBack}
          aria-label={prevLabel}
          className="text-text-secondary hover:enabled:bg-surface-interactive-hover hover:enabled:text-text-primary inline-flex cursor-pointer items-center justify-center px-1 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Icon icon={ChevronLeft} className="h-3.5 w-3.5" />
        </button>
      </PaneTooltip>

      <span aria-hidden className="bg-border-default h-3.5 w-px shrink-0 self-center" />

      <PaneTooltip label={nextLabel} disabled={!canForward}>
        <button
          type="button"
          disabled={!canForward}
          onClick={onForward}
          aria-label={nextLabel}
          className="text-text-secondary hover:enabled:bg-surface-interactive-hover hover:enabled:text-text-primary inline-flex cursor-pointer items-center justify-center px-1 disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Icon icon={ChevronRight} className="h-3.5 w-3.5" />
        </button>
      </PaneTooltip>
    </div>
  );
};
