import Trash from '@boluo/icons/Trash';
import { RefreshButton } from '@boluo/ui/RefreshButton';
import type { FC, ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import { Notice } from './entries/Notice';
import { ConfirmButton } from './pane-note/ConfirmButton';

interface Props {
  explanation: ReactNode;
  needsRefresh: boolean;
  onDiscardUnsaved: (() => void) | null;
  keepCopyButton?: ReactNode;
}

export const CannotSaveNotice: FC<Props> = ({
  explanation,
  needsRefresh,
  onDiscardUnsaved,
  keepCopyButton,
}) => (
  <div role="alert">
    <Notice>
      <p>{explanation}</p>
      {(needsRefresh || onDiscardUnsaved != null) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {needsRefresh && (
            <RefreshButton small>
              <FormattedMessage defaultMessage="Refresh" />
            </RefreshButton>
          )}
          {keepCopyButton}
          {onDiscardUnsaved != null && (
            <ConfirmButton
              label={
                <>
                  <Trash />
                  <FormattedMessage defaultMessage="Discard changes" />
                </>
              }
              confirmLabel={<FormattedMessage defaultMessage="Discard" />}
              question={
                <FormattedMessage defaultMessage="Discard unsaved changes? This cannot be undone." />
              }
              onConfirm={onDiscardUnsaved}
            />
          )}
        </div>
      )}
    </Notice>
  </div>
);
