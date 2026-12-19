import {
  FloatingFocusManager,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import Gamemaster from '@boluo/icons/Gamemaster';
import { Button } from '@boluo/ui/Button';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import Icon from '@boluo/ui/Icon';
import clsx from 'clsx';
import { type FC, useId } from 'react';
import { useIntl } from 'react-intl';
import { gmModeMessages } from './messages';

interface GmModeModalProps {
  readonly open: boolean;
  readonly className?: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export const GmModeModal: FC<GmModeModalProps> = ({ open, className, onConfirm, onCancel }) => {
  const intl = useIntl();
  const titleId = useId();
  const descId = useId();
  const { refs, context } = useFloating({
    open,
    onOpenChange: (next) => {
      if (!next) onCancel();
    },
  });
  const { setFloating } = useFloatingSetters(refs);
  const { getFloatingProps } = useInteractions([
    useDismiss(context, { outsidePress: false }),
    useRole(context, { role: 'alertdialog' }),
  ]);

  if (!open) return null;

  return (
    <div
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      className={clsx(
        'bg-surface-backdrop absolute inset-0 z-20 flex items-center justify-center p-4 backdrop-blur-[1px]',
        className,
      )}
    >
      <FloatingFocusManager context={context} modal={false} returnFocus={false}>
        <div
          ref={setFloating}
          aria-labelledby={titleId}
          aria-describedby={descId}
          className="bg-pane-bg border-border-strong animate-pane-pop-in flex max-h-full w-full max-w-88 flex-col gap-3 overflow-y-auto rounded-md border p-4 text-sm shadow-2xl focus:outline-none"
          {...getFloatingProps()}
        >
          <div className="flex items-center gap-2">
            <Icon icon={Gamemaster} className="text-text-primary shrink-0" />
            <h2 id={titleId} className="text-text-primary text-base font-semibold">
              {intl.formatMessage(gmModeMessages.confirmTitle)}
            </h2>
          </div>
          <p id={descId} className="text-text-secondary leading-relaxed">
            {intl.formatMessage(gmModeMessages.confirmDescription)}
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button small onClick={onCancel}>
              {intl.formatMessage(gmModeMessages.cancel)}
            </Button>
            <Button small variant="primary" onClick={onConfirm}>
              {intl.formatMessage(gmModeMessages.confirm)}
            </Button>
          </div>
        </div>
      </FloatingFocusManager>
    </div>
  );
};
