import clsx from 'clsx';
import ChevronDown from '@boluo/icons/ChevronDown';
import React from 'react';
import { BUTTON_COLORS, DISABLED_BUTTON_COLORS } from './buttonStyles';

interface ExtendedButtonProps {
  small?: boolean;
  variant?: 'primary' | 'default' | 'switch' | 'danger' | 'detail';
  /** Makes it a toggle button, which is announced as pressed or not. */
  on?: boolean;
  /** Only looks pressed, for example while the pane it opens is there. */
  active?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

export type ButtonProps = React.ComponentPropsWithoutRef<'button'> & ExtendedButtonProps;

export const Button: React.FC<ButtonProps> = function Button({
  children,
  className,
  variant = 'default',
  small = false,
  on,
  active,
  ref,
  ...props
}: ButtonProps) {
  if (props.type == null) {
    props.type = 'button';
  }
  return (
    <button
      className={clsx(
        'Button enabled:cursor-pointer disabled:cursor-not-allowed',
        'appearance-none select-none focus-visible:outline-none',
        'ring-border-focus inline-flex items-center justify-center not-disabled:focus:ring',
        'm-0 gap-1 rounded-sm',
        'pressed:[&_.detail-arrow]:rotate-180',
        small ? 'min-h-7 px-3 py-0.5 text-sm' : 'px-4 py-2 text-base',
        'border',
        DISABLED_BUTTON_COLORS,
        'disabled:shadow-[0_-1px_0_var(--color-action-disabled-border)_inset]',
        (variant === 'default' || variant === 'detail') && [
          BUTTON_COLORS.default,
          'shadow-[0_-1px_0_var(--color-action-secondary-border)_inset,0_1px_3px_rgba(0,0,0,0.05)]',
          'pressed:shadow-[0_1px_0_0_var(--color-action-secondary-border)_inset]',
        ],
        variant === 'danger' && [
          BUTTON_COLORS.danger,
          'shadow-[0_-1px_0_var(--color-action-danger-border)_inset,0_1px_3px_rgba(0,0,0,0.05)]',
          'pressed:border-b-action-danger-bg-active pressed:shadow-[0_1px_0_0_var(--color-action-danger-border)_inset]',
        ],
        variant === 'primary' && [
          BUTTON_COLORS.primary,
          'shadow-[0_-1px_0_var(--color-action-primary-border)_inset,0_1px_3px_rgba(0,0,0,0.05)]',
          'pressed:shadow-[0_1px_0_0_var(--color-action-primary-border)_inset]',
        ],
        className,
      )}
      data-active={active}
      aria-pressed={on}
      ref={ref}
      {...props}
    >
      {children}
      {variant === 'detail' && (
        <span
          data-active={active}
          className="detail-arrow text-action-toggle-icon transform transition-transform duration-100"
        >
          <ChevronDown />
        </span>
      )}
    </button>
  );
};
