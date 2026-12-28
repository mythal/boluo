import clsx from 'clsx';
import React from 'react';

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
        className,
        'ButtonInline inline-flex items-center justify-center gap-1 rounded-sm px-[0.5em] transition-shadow duration-100',
        // 'ring-border-focus focus:ring',
        'cursor-pointer border disabled:cursor-not-allowed',
        small ? 'h-6 py-0 text-xs' : 'py-0.5 text-[80%]',
        variant === 'default' && [
          'text-text-primary',
          'bg-action-secondary-bg shadow-action-secondary-border pressed:shadow-[0_1px_0_0_inset] shadow-[0_-1px_0_0_inset]',
          'border-action-secondary-border',
          'hover:enabled:bg-action-secondary-bg-hover',
          groupHover && 'group-hover:bg-action-secondary-bg-hover',
          'pressed:bg-action-secondary-bg-active',
          'disabled:bg-action-secondary-bg-disabled disabled:text-text-muted disabled:opacity-50',
        ],
        variant === 'primary' && [
          'text-action-primary-text',
          'bg-action-primary-bg border-action-primary-border shadow-action-primary-border pressed:shadow-[0_1px_0_0_inset] shadow-[0_-1px_0_0_inset]',
          'hover:bg-action-primary-bg-hover',
          groupHover && 'group-hover:bg-action-primary-bg-hover',
          'pressed:bg-action-primary-bg-active pressed:border-b-action-primary-bg-active pressed:shadow-[0_1px_0_0_var(--color-action-primary-border)_inset]',
          'disabled:bg-action-primary-bg-disabled disabled:border-action-primary-border-disabled disabled:text-text-inverted-secondary disabled:shadow-action-primary-border-disabled disabled:cursor-not-allowed',
        ],
      )}
      ref={ref}
      {...props}
    >
      {children}
    </button>
  );
};
