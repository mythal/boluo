import { Popover } from '@boluo/ui/Popover';
import { type PopoverState, usePopover } from '@boluo/ui/hooks/usePopover';
import clsx from 'clsx';
import { type FC, type ReactNode, useId } from 'react';
import { ConfirmActions } from './ConfirmActions';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opensOnTrigger?: boolean;
  trigger: (props: PopoverState['triggerProps']) => ReactNode;
  children: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: () => void;
  isConfirming?: boolean;
  className?: string;
}

export const ConfirmPopover: FC<Props> = ({
  open,
  onOpenChange,
  opensOnTrigger = true,
  trigger,
  children,
  confirmLabel,
  onConfirm,
  isConfirming = false,
  className = 'w-64',
}) => {
  const questionId = useId();
  const popover = usePopover({
    open,
    onOpenChange,
    opensOnTrigger,
    role: 'alertdialog',
    hasArrow: true,
  });
  return (
    <>
      {trigger(popover.triggerProps)}
      <Popover popover={popover} aria-labelledby={questionId} className={clsx('p-3', className)}>
        <div id={questionId}>{children}</div>
        <ConfirmActions
          confirmLabel={confirmLabel}
          onConfirm={onConfirm}
          isConfirming={isConfirming}
          onCancel={() => onOpenChange(false)}
        />
      </Popover>
    </>
  );
};
