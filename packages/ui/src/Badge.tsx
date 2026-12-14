import clsx from 'clsx';
import {
  type ComponentPropsWithoutRef,
  type FC,
  type ReactNode,
  type Ref,
  useLayoutEffect,
  useRef,
} from 'react';

export interface BadgeCountdown {
  readonly durationMs: number;
  readonly expiresAt?: number;
}

export interface BadgeProps extends Omit<ComponentPropsWithoutRef<'div'>, 'onClick'> {
  icon?: ReactNode;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  /** Animated bottom countdown bar draining from 1 to 0 over `durationMs`. */
  countdown?: BadgeCountdown;
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}

const BadgeCountdownBar: FC<{ countdown: BadgeCountdown }> = ({ countdown }) => {
  const barRef = useRef<HTMLSpanElement>(null);
  const { durationMs, expiresAt } = countdown;

  useLayoutEffect(() => {
    const el = barRef.current;
    if (el == null) return;
    const remaining =
      expiresAt != null ? Math.max(0, Math.min(durationMs, expiresAt - Date.now())) : durationMs;
    const elapsed = durationMs - remaining;
    el.style.animationDuration = `${durationMs}ms`;
    el.style.animationDelay = `-${elapsed}ms`;
  }, [durationMs, expiresAt]);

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

  return (
    <div
      {...props}
      ref={ref}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (clickable && !event.defaultPrevented && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          event.currentTarget.click();
        }
      }}
      className={clsx(
        'Badge bg-surface-canvas border-border-default inline-flex gap-1 rounded border px-1 py-0.5 text-xs',
        hasCountdown && 'relative overflow-hidden',
        onClick != null
          ? 'hover:bg-surface-interactive-hover active:bg-surface-interactive-active hover:active:border-border-strong cursor-pointer select-none not-disabled:focus:ring'
          : '',
        className,
      )}
    >
      {icon}
      {children}
      {hasCountdown && (
        <BadgeCountdownBar
          key={`${countdown.durationMs}:${countdown.expiresAt ?? ''}`}
          countdown={countdown}
        />
      )}
    </div>
  );
};
