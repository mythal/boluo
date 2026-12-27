import {
  autoUpdate,
  FloatingPortal,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
} from '@floating-ui/react';
import { Button } from '@boluo/ui/Button';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';

interface TriggerProps extends Record<string, unknown> {
  ref: (node: HTMLButtonElement | null) => void;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opensOnTrigger?: boolean;
  trigger: (props: TriggerProps) => ReactNode;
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
  const { refs, context, floatingStyles } = useFloating({
    open,
    placement: 'bottom-end',
    onOpenChange,
    middleware: [shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  const click = useClick(context, { enabled: opensOnTrigger });
  const dismiss = useDismiss(context);
  const { getReferenceProps, getFloatingProps } = useInteractions([click, dismiss]);
  return (
    <>
      {trigger({ ref: setReference, ...getReferenceProps() })}
      {open && (
        <FloatingPortal>
          <div
            ref={setFloating}
            style={floatingStyles}
            className={clsx('z-overlay', className)}
            {...getFloatingProps()}
          >
            <FloatingBox className="p-3">
              {children}
              <div className="flex justify-end gap-2 pt-3">
                <Button small type="button" onClick={() => onOpenChange(false)}>
                  <FormattedMessage defaultMessage="Cancel" />
                </Button>
                <Button
                  small
                  variant="danger"
                  type="button"
                  onClick={onConfirm}
                  disabled={isConfirming}
                >
                  {confirmLabel}
                </Button>
              </div>
            </FloatingBox>
          </div>
        </FloatingPortal>
      )}
    </>
  );
};
