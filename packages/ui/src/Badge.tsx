import clsx from 'clsx';
import { type ComponentPropsWithoutRef, type FC, type ReactNode, type Ref, useRef } from 'react';
import { type Countdown, countdownKey, useCountdownAnimation } from './hooks/useCountdownAnimation';

export interface BadgeProps extends Omit<ComponentPropsWithoutRef<'div'>, 'onClick'> {
  icon?: ReactNode;
  variant?: 'default' | 'warning';
  size?: 'sm' | 'md';
  on?: boolean;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  /** Animated bottom countdown bar draining from 1 to 0 over `durationMs`. */
  countdown?: Countdown;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

const BadgeCountdownBar: FC<{ countdown: Countdown }> = ({ countdown }) => {
  const barRef = useRef<HTMLSpanElement>(null);
  useCountdownAnimation(barRef, countdown);

  return (
    <span
      aria-hidden="true"
      className="bg-brand-strong/15 pointer-events-none absolute inset-x-0 bottom-0 h-[2px]"
    >
      <span
        ref={barRef}
        className="animate-badge-countdown bg-brand-strong/75 block h-full w-full"
      />
    </span>
  );
};

export const Badge: FC<BadgeProps> = ({
  icon,
  variant = 'default',
  size = 'sm',
  on,
  children,
  onClick,
  onKeyDown,
  countdown,
  className,
  ref,
  ...props
}) => {
  const clickable = onClick != null;
  const hasCountdown = countdown != null && countdown.durationMs > 0;
  const pressed = on ?? props['aria-pressed'];
  const isPressed = pressed === true || pressed === 'true';

  return (
    <div
      {...props}
      ref={ref}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-pressed={pressed}
      onClick={onClick}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (clickable && !event.defaultPrevented && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          event.currentTarget.click();
        }
      }}
      className={clsx(
        'Badge inline-flex items-center rounded border',
        size === 'md' ? 'gap-1.5 px-2 py-0.5 text-sm' : 'gap-1 px-1 py-0.5 text-xs',
        variant === 'warning'
          ? 'border-state-warning-border bg-state-warning-bg text-state-warning-text'
          : isPressed
            ? 'bg-action-toggle-selected-bg border-border-strong text-action-toggle-text'
            : 'bg-surface-canvas border-border-default',
        hasCountdown && 'relative overflow-hidden',
        onClick != null
          ? clsx(
              'ring-border-focus active:bg-surface-interactive-active hover:active:border-border-strong cursor-pointer select-none focus:outline-none not-disabled:focus:ring',
              !isPressed && 'hover:bg-surface-interactive-hover',
            )
          : '',
        className,
      )}
    >
      {icon}
      {children}
      {hasCountdown && <BadgeCountdownBar key={countdownKey(countdown)} countdown={countdown} />}
    </div>
  );
};
