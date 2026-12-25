import { Button } from '@boluo/ui/Button';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';

interface Props {
  busy: boolean;
  canSave: boolean;
  onDiscard: () => void;
  onSave: () => void;
}

export const UnsavedChangesBar: FC<Props> = ({ busy, canSave, onDiscard, onSave }) => (
  <div className="border-state-warning-border bg-state-warning-bg/70 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 text-sm">
    <span className="text-state-warning-text font-medium">
      <FormattedMessage defaultMessage="You have unsaved changes." />
    </span>
    <div className="flex items-center gap-1.5">
      <Button small disabled={busy} onClick={onDiscard}>
        <FormattedMessage defaultMessage="Discard" />
      </Button>
      <Button small variant="primary" disabled={!canSave} onClick={onSave}>
        <FormattedMessage defaultMessage="Save & continue" />
      </Button>
    </div>
  </div>
);
