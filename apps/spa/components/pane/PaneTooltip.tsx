import type { Placement } from '@floating-ui/react';
import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import { useTooltip } from '@boluo/ui/hooks/useTooltip';
import { TooltipBox } from '@boluo/ui/TooltipBox';
import type { FC, ReactNode } from 'react';

interface Props {
  label: ReactNode;
  placement?: Placement;
  disabled?: boolean;
  children: ReactNode;
}

export const PaneTooltip: FC<Props> = ({
  label,
  placement = 'bottom',
  disabled = false,
  children,
}) => {
  const isTouch = useIsTouch();
  const {
    showTooltip,
    setReference,
    setFloating,
    getFloatingProps,
    getReferenceProps,
    floatingStyles,
  } = useTooltip(placement);

  return (
    <span ref={setReference} {...getReferenceProps()} className="inline-flex shrink-0">
      {children}
      <TooltipBox
        show={!disabled && !isTouch && showTooltip}
        ref={setFloating}
        style={floatingStyles}
        {...getFloatingProps()}
        className="TooltipBox dark bg-tooltip-bg text-tooltip-text z-overlay pointer-events-none w-max rounded-sm px-2 py-1 text-xs shadow-lg"
      >
        {label}
      </TooltipBox>
    </span>
  );
};
