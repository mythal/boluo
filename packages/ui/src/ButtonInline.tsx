import clsx from 'clsx';
import React from 'react';
import { BUTTON_COLORS, DISABLED_BUTTON_COLORS, KEYBOARD_FOCUS_RING } from './buttonStyles';

interface ExtendedButtonInlineProps {
  variant?: 'default' | 'primary';
  small?: boolean;
  groupHover?: boolean;
  ref?: React.Ref<HTMLButtonElement>;
}

export type ButtonInlineProps = React.ComponentPropsWithoutRef<'button'> &
  ExtendedButtonInlineProps;

export const ButtonInline: React.FC<ButtonInlineProps> = function ButtonInline({
  children,
  className,
  variant = 'default',
  small = false,
  groupHover,
  ref,
  ...props
}: ButtonInlineProps) {
  if (props.type == null) {
    props.type = 'button';
  }
  return (
    <button
      className={clsx(
        'ButtonInline inline-flex items-center justify-center gap-1 rounded-sm px-[0.5em] transition-shadow duration-100',
        KEYBOARD_FOCUS_RING,
        'cursor-pointer border disabled:cursor-not-allowed',
        DISABLED_BUTTON_COLORS,
        'disabled:shadow-action-disabled-border',
        small ? 'h-6 py-0 text-xs' : 'py-0.5 text-[80%]',
        variant === 'default' && [
          'text-text-primary',
          BUTTON_COLORS.default,
          'shadow-action-secondary-border pressed:shadow-[0_1px_0_0_inset] shadow-[0_-1px_0_0_inset]',
          groupHover && 'group-hover:bg-action-secondary-bg-hover',
        ],
        variant === 'primary' && [
          BUTTON_COLORS.primary,
          'shadow-action-primary-border pressed:shadow-[0_1px_0_0_inset] shadow-[0_-1px_0_0_inset]',
          groupHover && 'group-hover:bg-action-primary-bg-hover',
          'pressed:border-b-action-primary-bg-active pressed:shadow-[0_1px_0_0_var(--color-action-primary-border)_inset]',
        ],
        className,
      )}
      ref={ref}
      {...props}
    >
      {children}
    </button>
  );
};
