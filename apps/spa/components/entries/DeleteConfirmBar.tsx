import Trash from '@boluo/icons/Trash';
import { Button } from '@boluo/ui/Button';
import { type FC, type ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';

export const DeleteConfirmBar: FC<{
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children: ReactNode;
}> = ({ busy, onCancel, onConfirm, children }) => (
  <div className="border-state-danger-border bg-state-danger-bg/40 shrink-0 space-y-2 border-t p-2.5">
    <p className="text-state-danger-text text-sm font-medium wrap-anywhere">{children}</p>
    <div className="flex items-center justify-end gap-1.5">
      <Button small disabled={busy} onClick={onCancel}>
        <FormattedMessage defaultMessage="Cancel" />
      </Button>
      <Button small variant="danger" disabled={busy} onClick={onConfirm}>
        <Trash className="h-3.5 w-3.5" />
        <FormattedMessage defaultMessage="Confirm" />
      </Button>
    </div>
  </div>
);
