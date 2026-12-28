'use client';
import { FloatingPortal } from '@floating-ui/react';
import clsx from 'clsx';
import { type FC, type ReactNode } from 'react';

interface Props extends React.HTMLAttributes<HTMLDivElement> {
  show: boolean;
  children?: ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}

export const TooltipBox: FC<Props> = ({ show, children, className, ref, ...props }) => {
  if (!show) return null;
  return (
    <FloatingPortal>
      <div
        ref={ref}
        {...props}
        className={clsx(
          'TooltipBox dark bg-tooltip-bg text-tooltip-text z-overlay pointer-events-none w-max max-w-[min(24rem,calc(100vw-1rem))] rounded-sm px-2 py-1 text-left text-sm shadow-lg',
          className,
        )}
      >
        {children}
      </div>
    </FloatingPortal>
  );
};
