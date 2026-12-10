import X from '@boluo/icons/X';
import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

interface Props {
  /** Shows a close button. */
  onDismiss?: () => void;
}

export const ExperimentalNotice: FC<Props> = ({ onDismiss }) => {
  const intl = useIntl();
  return (
    <div className="bg-state-warning-bg text-state-warning-text border-state-warning-border flex items-start gap-2 rounded-sm border py-2 pr-1.5 pl-3 text-xs">
      <span className="flex-1 self-center">
        <FormattedMessage defaultMessage="Maps are experimental. Map data will be cleared in a later version, so do not use them to keep anything important." />
      </span>
      {onDismiss != null && (
        <button
          type="button"
          aria-label={intl.formatMessage({ defaultMessage: 'Close' })}
          onClick={onDismiss}
          className="hover:bg-surface-muted inline-flex shrink-0 cursor-pointer rounded-sm p-1"
        >
          <X />
        </button>
      )}
    </div>
  );
};
