import {
  FloatingDelayGroup,
  autoUpdate,
  flip,
  offset,
  shift,
  useDelayGroup,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
  type Placement,
} from '@floating-ui/react';
import { Kbd } from '@boluo/ui/Kbd';
import { TooltipBox } from '@boluo/ui/TooltipBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import clsx from 'clsx';
import { useState, type FC, type ReactNode } from 'react';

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

export interface EditorTooltipOptions {
  label: string;
  shortcut?: string;
  description?: string;
  placement?: Placement;
  disabled?: boolean;
}

export const useEditorTooltip = ({
  label,
  shortcut,
  description,
  placement = 'bottom-start',
  disabled = false,
}: EditorTooltipOptions) => {
  const isTouch = useIsTouch();
  const [open, setOpen] = useState(false);
  const enabled = !disabled && !isTouch;
  const shown = open && enabled;

  const { refs, floatingStyles, context } = useFloating({
    open: shown,
    onOpenChange: setOpen,
    placement,
    middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });

  const { delay } = useDelayGroup(context);
  const hover = useHover(context, { enabled, move: false, delay });
  const focus = useFocus(context, { enabled });
  const dismiss = useDismiss(context, { referencePress: true });
  const role = useRole(context, { role: 'tooltip' });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss, role]);
  const { setReference, setFloating } = useFloatingSetters(refs);

  const tooltip = (
    <TooltipBox
      show={shown}
      ref={setFloating}
      style={floatingStyles}
      {...getFloatingProps()}
      className={clsx(
        'TooltipBox dark bg-tooltip-bg text-tooltip-text border-tooltip-border z-overlay pointer-events-none max-w-72 rounded-sm border text-left text-sm shadow-lg',
        description != null ? 'px-3 py-2' : 'px-2.5 py-1.5',
      )}
    >
      <div className="flex items-center justify-between gap-2.5">
        <span className={clsx(description != null && 'font-medium')}>{label}</span>
        {shortcut != null && (
          <span className="shrink-0">
            <Kbd variant="small">{shortcut}</Kbd>
          </span>
        )}
      </div>
      {description != null && (
        <p className="text-tooltip-text-secondary mt-1 leading-snug">{description}</p>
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
