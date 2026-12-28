import { FloatingDelayGroup } from '@floating-ui/react';
import { Kbd } from '@boluo/ui/Kbd';
import { TooltipBox } from '@boluo/ui/TooltipBox';
import { type TooltipOptions, useTooltip } from '@boluo/ui/hooks/useTooltip';
import clsx from 'clsx';
import type { FC, ReactNode } from 'react';

const OPEN_DELAY_MS = 350;
const CLOSE_DELAY_MS = 80;
const GROUP_TIMEOUT_MS = 300;

export const TooltipGroup: FC<{ children: ReactNode }> = ({ children }) => (
  <FloatingDelayGroup
    delay={{ open: OPEN_DELAY_MS, close: CLOSE_DELAY_MS }}
    timeoutMs={GROUP_TIMEOUT_MS}
  >
    {children}
  </FloatingDelayGroup>
);

export interface EditorTooltipOptions extends Omit<TooltipOptions, 'showsOnTouch'> {
  label: string;
  shortcut?: string;
  description?: string;
}

export const useEditorTooltip = ({
  label,
  shortcut,
  description,
  placement = 'bottom-start',
  disabled,
}: EditorTooltipOptions) => {
  const { setReference, getReferenceProps, tooltipProps, shown } = useTooltip({
    placement,
    disabled,
  });

  const tooltip = (
    <TooltipBox show={shown} {...tooltipProps} className="border-tooltip-border border">
      <div className="flex items-center justify-between gap-2.5">
        <span className={clsx(description != null && 'font-medium')}>{label}</span>
        {shortcut != null && (
          <span className="shrink-0">
            <Kbd variant="small">{shortcut}</Kbd>
          </span>
        )}
      </div>
      {description != null && (
        <p className="text-tooltip-text-secondary mt-1 max-w-72 leading-snug">{description}</p>
      )}
    </TooltipBox>
  );

  return { setReference, getReferenceProps, tooltip };
};

export interface TooltipProps extends EditorTooltipOptions {
  className?: string;
  children: ReactNode;
}

export const Tooltip: FC<TooltipProps> = ({ className, children, ...options }) => {
  const { setReference, getReferenceProps, tooltip } = useEditorTooltip(options);
  return (
    <>
      <span
        ref={setReference}
        {...getReferenceProps()}
        className={clsx('inline-flex shrink-0', className)}
      >
        {children}
      </span>
      {tooltip}
    </>
  );
};
