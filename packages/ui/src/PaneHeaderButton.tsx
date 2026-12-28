import clsx from 'clsx';
import React from 'react';
import { type ReactNode } from 'react';
import { KEYBOARD_FOCUS_RING } from './buttonStyles';

interface Props extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: ReactNode;
  isLoading?: boolean;
  active?: boolean;
  size?: 'small' | 'medium';
  ref?: React.Ref<HTMLButtonElement>;
}

export const PaneHeaderButton = ({
  icon,
  children,
  className,
  onClick,
  active,
  isLoading = false,
  size = 'medium',
  ref,
  ...props
}: Props) => {
  const expanded = props['aria-expanded'];
  const isExpanded = expanded === true || expanded === 'true';
  return (
    <button
      ref={ref}
      type={props.type ?? 'button'}
      onClick={isLoading ? undefined : onClick}
      aria-pressed={expanded == null ? active : undefined}
      className={clsx(
        'PaneHeaderButton',
        'h-pane-header-control inline-flex items-center gap-1 rounded-sm px-2',
        'transition-shadow duration-100',
        KEYBOARD_FOCUS_RING,
        active || isExpanded
          ? 'bg-action-toggle-selected-bg text-action-toggle-text shadow-[0_2px_0_0px_rgba(0,0,0,0.25)_inset]'
          : 'hover:bg-surface-interactive-hover active:bg-surface-interactive-active',
        isLoading ? 'cursor-wait' : 'cursor-pointer',
        size === 'medium' ? 'text-sm' : '',
        size === 'small' ? 'text-xs' : '',
        className,
      )}
      {...props}
    >
      {icon && <span>{icon}</span>}
      {children}
    </button>
  );
};
