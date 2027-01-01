import clsx from 'clsx';
import { type ReactNode, type Ref } from 'react';

interface Props extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  children: ReactNode;
  loading?: boolean;
  pressed?: boolean;
  expanded?: boolean;
  optimistic?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export const MessageToolbarButton = ({
  children,
  pressed,
  expanded,
  loading = false,
  optimistic = false,
  disabled = false,
  ref,
  ...props
}: Props) => {
  const isDisabled = optimistic || disabled;
  return (
    <button
      ref={ref}
      aria-pressed={pressed}
      aria-expanded={expanded}
      {...props}
      disabled={isDisabled}
      className={clsx(
        'MessageToolbarButton',
        'text-action-toggle-text inline-flex h-[30px] w-[30px] items-center justify-center rounded-sm text-base transition-colors',
        optimistic ? 'cursor-progress' : disabled ? 'cursor-default opacity-35' : 'cursor-pointer',
        pressed || expanded
          ? 'bg-action-toggle-selected-bg shadow-inner'
          : 'enabled:hover:bg-action-toggle-bg-hover',
        loading ? 'text-text-muted cursor-progress' : '',
      )}
    >
      {children}
    </button>
  );
};
