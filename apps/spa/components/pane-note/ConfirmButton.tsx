import { Button } from '@boluo/ui/Button';
import { type FC, type ReactNode, useState } from 'react';
import { ConfirmPopover } from '../ConfirmPopover';

interface Props {
  label: ReactNode;
  confirmLabel: ReactNode;
  question: ReactNode;
  onConfirm: () => void;
}

export const ConfirmButton: FC<Props> = ({ label, confirmLabel, question, onConfirm }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <ConfirmPopover
      open={isOpen}
      onOpenChange={setIsOpen}
      trigger={(props) => (
        <Button small {...props}>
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
