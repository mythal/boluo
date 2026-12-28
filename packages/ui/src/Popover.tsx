'use client';
import { FloatingFocusManager, FloatingPortal } from '@floating-ui/react';
import clsx from 'clsx';
import type { ComponentProps, FC, ReactNode } from 'react';
import { FloatingBox } from './FloatingBox';
import type { PopoverState } from './hooks/usePopover';

interface Props extends Pick<
  ComponentProps<'div'>,
  'className' | 'role' | 'aria-label' | 'aria-labelledby'
> {
  popover: PopoverState;
  /** `stay` is for popovers that show up by themselves, for example while the user is typing. */
  focus?: 'first-item' | 'box' | 'stay';
  returnFocus?: boolean;
  children: ReactNode;
}

export const Popover: FC<Props> = ({
  popover: { open, context, floatingProps },
  focus = 'box',
  returnFocus = true,
  className,
  children,
  ...props
}) => {
  if (!open) return null;
  const box = (
    <FloatingBox {...floatingProps} {...props} className={clsx('focus:outline-none', className)}>
      {children}
    </FloatingBox>
  );
  return (
    <FloatingPortal>
      {focus === 'stay' ? (
        box
      ) : (
        <FloatingFocusManager
          context={context}
          modal={false}
          initialFocus={focus === 'box' ? context.refs.floating : 0}
          returnFocus={returnFocus}
        >
          {box}
        </FloatingFocusManager>
      )}
    </FloatingPortal>
  );
};
