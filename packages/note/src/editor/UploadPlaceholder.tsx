import AlertTriangle from '@boluo/icons/AlertTriangle';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { CircleIndicator } from '@boluo/ui/CircleIndicator';
import type { FC } from 'react';
import { useIntl } from 'react-intl';

export type UploadStatus =
  | { readonly type: 'Uploading'; /** From 0 to 1. */ readonly progress: number }
  | { readonly type: 'Failed'; readonly reason: string; readonly onRetry: () => void };

export interface UploadPlaceholderProps {
  name: string;
  status: UploadStatus;
  onCancel: () => void;
}

export const UploadPlaceholder: FC<UploadPlaceholderProps> = ({ name, status, onCancel }) => {
  const intl = useIntl();
  const hasFailed = status.type === 'Failed';
  return (
    <div className="border-border-strong bg-surface-muted text-text-primary flex max-w-md flex-wrap items-center gap-x-3 gap-y-2 rounded border border-dashed px-3 py-2 text-sm">
      {hasFailed ? (
        <AlertTriangle className="text-state-danger-text shrink-0" />
      ) : (
        <CircleIndicator className="h-5 w-5 shrink-0" progress={status.progress} />
      )}
      <div className="min-w-32 flex-1" role={hasFailed ? 'alert' : 'status'}>
        <div className="truncate">
          {hasFailed
            ? intl.formatMessage({ defaultMessage: 'Failed to upload {name}' }, { name })
            : intl.formatMessage({ defaultMessage: 'Uploading {name}' }, { name })}
        </div>
        <div className="text-text-secondary text-xs">
          {hasFailed
            ? status.reason
            : intl.formatNumber(status.progress, { style: 'percent', maximumFractionDigits: 0 })}
        </div>
      </div>
      <div className="flex gap-2">
        {hasFailed && (
          <ButtonInline className="min-h-8 text-sm" variant="primary" onClick={status.onRetry}>
            {intl.formatMessage({ defaultMessage: 'Retry' })}
          </ButtonInline>
        )}
        <ButtonInline className="min-h-8 text-sm" onClick={onCancel}>
          {hasFailed
            ? intl.formatMessage({ defaultMessage: 'Remove' })
            : intl.formatMessage({ defaultMessage: 'Cancel' })}
        </ButtonInline>
      </div>
    </div>
  );
};
