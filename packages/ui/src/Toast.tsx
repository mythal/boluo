import X from '@boluo/icons/X';
import clsx from 'clsx';
import { type FC, type MouseEventHandler, type ReactNode, type Ref } from 'react';
import { useIntl } from 'react-intl';
import Icon from './Icon';

export interface ToastProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'onClick'> {
  icon?: ReactNode;
  action?: ReactNode;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  onDismiss?: MouseEventHandler<HTMLButtonElement>;
  muted?: boolean;
  animate?: boolean;
  ref?: Ref<HTMLDivElement>;
}

export const Toast: FC<ToastProps> = ({
  icon,
  action,
  onClick,
  onDismiss,
  muted = false,
  animate = true,
  role = 'status',
  'aria-live': ariaLive = 'polite',
  className,
  children,
  ref,
  ...props
}) => {
  const intl = useIntl();
  const dismissLabel = intl.formatMessage({ defaultMessage: 'Dismiss' });

  const bodyClassName = clsx(
    'flex min-w-0 flex-1 items-center gap-2 py-2 pl-3.5 leading-snug',
    action != null ? 'pr-2.5' : onDismiss != null ? 'pr-3' : 'pr-3.5',
    muted && 'text-tooltip-text-secondary',
  );

  const bodyContent = (
    <>
      {icon != null && <span className="inline-flex shrink-0 items-center">{icon}</span>}
      {children}
    </>
  );

  return (
    <div
      ref={ref}
      role={role}
      aria-live={ariaLive}
      className={clsx(
        'Toast font-ui bg-tooltip-bg text-tooltip-text flex w-fit max-w-full items-stretch overflow-hidden rounded-sm border text-base transition-colors select-none',
        animate && 'animate-pane-pop-in',
        muted
          ? 'border-tooltip-border/65 shadow-[0_4px_14px_rgba(0,0,0,0.28)]'
          : 'border-tooltip-border shadow-[0_8px_24px_rgba(0,0,0,0.42)]',
        className,
      )}
      {...props}
    >
      {onClick != null ? (
        <button
          type="button"
          onClick={onClick}
          className={clsx(
            bodyClassName,
            'cursor-pointer transition-colors hover:bg-white/10 active:bg-white/15',
          )}
        >
          {bodyContent}
        </button>
      ) : (
        <div className={bodyClassName}>{bodyContent}</div>
      )}
      {action != null && (
        <div
          className={clsx(
            'flex shrink-0 items-center py-1.5',
            onDismiss != null ? 'pr-2.5' : 'pr-3',
          )}
        >
          {action}
        </div>
      )}
      {onDismiss != null && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="text-tooltip-text-secondary hover:text-tooltip-text border-tooltip-border/60 flex shrink-0 cursor-pointer items-center justify-center border-l px-3 transition-colors hover:bg-white/10 active:bg-white/15"
        >
          <Icon icon={X} className="h-4 w-4" />
        </button>
      )}
    </div>
  );
};
