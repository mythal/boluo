import { Button } from '@boluo/ui/Button';
import { type FC, type ReactNode, useState } from 'react';
import { ConfirmPopover } from '../ConfirmPopover';

interface Props {
  label: ReactNode;
  confirmLabel: ReactNode;
  question: ReactNode;
  disabled?: boolean;
  isLoading?: boolean;
  onConfirm: () => void;
}

export const ConfirmButton: FC<Props> = ({
  label,
  confirmLabel,
  question,
  disabled = false,
  isLoading = false,
  onConfirm,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  if ((disabled || isLoading) && isOpen) {
    setIsOpen(false);
  }
  return (
    <ConfirmPopover
      open={isOpen && !disabled && !isLoading}
      onOpenChange={setIsOpen}
      trigger={(props) => (
        <Button
          small
          disabled={disabled || isLoading}
          aria-busy={isLoading || undefined}
          {...props}
        >
          {label}
        </Button>
      )}
      confirmLabel={confirmLabel}
      onConfirm={() => {
        setIsOpen(false);
        onConfirm();
      }}
    >
      {question}
    </ConfirmPopover>
  );
};
