import {
  autoUpdate,
  type Placement,
  useDelayGroup,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
} from '@floating-ui/react';
import { useCallback, useState } from 'react';
import { floatingMiddleware } from '../floatingGap';
import { useFloatingSetters } from './useFloatingSetters';
import { useIsTouch } from './useIsTouch';

const REST_MS = 200;

export interface TooltipOptions {
  readonly placement?: Placement;
  readonly disabled?: boolean;
  /** For what cannot be found out otherwise. On a button it stays there after the tap. */
  readonly showsOnTouch?: boolean;
}

/** Waits as long as the `FloatingDelayGroup` around it says, if there is one. */
export const useTooltip = ({
  placement = 'bottom',
  disabled = false,
  showsOnTouch = false,
}: TooltipOptions = {}) => {
  const isTouch = useIsTouch();
  const [open, setOpen] = useState(false);
  const enabled = !disabled && (showsOnTouch || !isTouch);
  const shown = open && enabled;

  const { refs, floatingStyles, context } = useFloating({
    open: shown,
    onOpenChange: setOpen,
    middleware: floatingMiddleware(),
    placement,
    whileElementsMounted: autoUpdate,
  });

  const { delay, initialDelay } = useDelayGroup(context);
  const isGrouped = initialDelay !== 0;
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useHover(context, { enabled, move: false, ...(isGrouped ? { delay } : { restMs: REST_MS }) }),
    useFocus(context, { enabled }),
    useDismiss(context, { referencePress: true }),
    useRole(context, { role: 'tooltip' }),
  ]);
  const { setReference, setFloating } = useFloatingSetters(refs);
  return {
    setReference,
    getReferenceProps,
    /** For the `TooltipBox`. */
    tooltipProps: getFloatingProps({ ref: setFloating, style: floatingStyles }),
    shown,
    dismiss: useCallback(() => setOpen(false), []),
  };
};
