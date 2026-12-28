'use client';
import type { FC, ReactNode } from 'react';
import { type TooltipOptions, useTooltip } from './hooks/useTooltip';
import { TooltipBox } from './TooltipBox';

interface Props extends TooltipOptions {
  content: ReactNode;
  /** Of the element around the children. */
  className?: string;
  children: ReactNode;
}

export const Tooltip: FC<Props> = ({
  content,
  className = 'inline-flex shrink-0',
  children,
  disabled = false,
  ...options
}) => {
  const { setReference, getReferenceProps, tooltipProps, shown } = useTooltip({
    ...options,
    disabled: disabled || content == null,
  });
  return (
    <span ref={setReference} {...getReferenceProps()} className={className}>
      {children}
      <TooltipBox show={shown} {...tooltipProps}>
        {content}
      </TooltipBox>
    </span>
  );
};
