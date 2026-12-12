'use client';
import { FloatingPortal } from '@floating-ui/react';
import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';

interface Props extends React.HTMLAttributes<HTMLDivElement> {
  show: boolean;
  defaultStyle?: boolean;
  children: ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}

export const TooltipBox: FC<Props> = ({
  show,
  children,
  defaultStyle = false,
  className,
  ref,
  ...props
}) => {
  if (!show) return null;
  return (
    <FloatingPortal>
      <div
        ref={ref}
        className={
          defaultStyle
            ? 'TooltipBox dark bg-tooltip-bg text-tooltip-text z-overlay rounded-sm px-2 py-1 text-sm shadow-lg'
            : clsx('z-overlay', className)
        }
        {...props}
      >
        {children}
      </div>
    </FloatingPortal>
  );
};
