import { Button } from '@boluo/ui/Button';
import type { FC, ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';

interface Props {
  confirmLabel: ReactNode;
  onConfirm: () => void;
  isConfirming: boolean;
  onCancel: () => void;
  focusesCancel?: boolean;
}

export const ConfirmActions: FC<Props> = ({
  confirmLabel,
  onConfirm,
  isConfirming,
  onCancel,
  focusesCancel = false,
}) => (
  <div className="flex justify-end gap-2 pt-3">
    <Button small autoFocus={focusesCancel} onClick={onCancel}>
      <FormattedMessage defaultMessage="Cancel" />
    </Button>
    <Button small variant="danger" onClick={onConfirm} disabled={isConfirming}>
      {confirmLabel}
    </Button>
  </div>
);
