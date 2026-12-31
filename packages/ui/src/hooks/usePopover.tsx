import {
  arrow,
  autoUpdate,
  type Middleware,
  type MiddlewareState,
  type OpenChangeReason,
  type Placement,
  type Side,
  size,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useMergeRefs,
  useRole,
} from '@floating-ui/react';
import { type Ref, useLayoutEffect, useState } from 'react';
import {
  ARROW_FLOATING_GAP,
  WINDOW_EDGE_PADDING,
  FLOATING_GAP,
  floatingMiddleware,
} from '../floatingPosition';
import { useFloatingSetters } from './useFloatingSetters';

const ARROW_ROUNDED_CORNER_PADDING = 6;

const middlewareWithGap = (gap: number): readonly Middleware[] => [
  ...floatingMiddleware(gap),
  size({
    padding: WINDOW_EDGE_PADDING,
    apply: ({ availableHeight, elements }) => {
      elements.floating.style.setProperty('--popover-available-height', `${availableHeight}px`);
    },
  }),
];
const DEFAULT_MIDDLEWARE = middlewareWithGap(FLOATING_GAP);
const ARROW_MIDDLEWARE = middlewareWithGap(ARROW_FLOATING_GAP);

const getSide = (placement: Placement): Side => placement.split('-')[0] as Side;

export interface ArrowMiddleware extends Middleware {
  readonly name: 'arrow';
  readonly fn: (state: MiddlewareState) => { data?: { x: number } | { y: number } };
}

export interface PopoverOptions {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean, reason?: OpenChangeReason) => void;
  readonly placement?: Placement;
  /** An `alert` is only read out. The trigger does not say that it opens something. */
  readonly role?: 'dialog' | 'alertdialog' | 'menu' | 'alert' | 'tooltip';
  readonly opensOnTrigger?: boolean;
  /** Close before the handlers of the focused element see the key. */
  readonly closesOnEscapeFirst?: boolean;
  readonly triggerRef?: Ref<HTMLButtonElement>;
  readonly positionReference?: HTMLElement | null;
  /** For a popover that says something about its trigger. Menus do without. */
  readonly hasArrow?: boolean;
  /** For an arrow that does not point at the middle of `positionReference`. */
  readonly arrowMiddleware?: ArrowMiddleware;
  readonly middleware?: readonly Middleware[];
  readonly nodeId?: string;
}

export const usePopover = ({
  open,
  onOpenChange,
  placement = 'bottom-end',
  role = 'dialog',
  opensOnTrigger = true,
  closesOnEscapeFirst = false,
  triggerRef,
  positionReference,
  hasArrow = false,
  arrowMiddleware,
  middleware = hasArrow ? ARROW_MIDDLEWARE : DEFAULT_MIDDLEWARE,
  nodeId,
}: PopoverOptions) => {
  const [arrowElement, setArrowElement] = useState<SVGSVGElement | null>(null);
  const {
    refs,
    floatingStyles,
    middlewareData,
    placement: finalPlacement,
    update,
    context,
  } = useFloating({
    nodeId,
    open,
    onOpenChange: (nextOpen, event, reason) => {
      // Otherwise the same key also closes the pane or the modal around the popover.
      if (!nextOpen && reason === 'escape-key') event?.preventDefault();
      onOpenChange(nextOpen, reason);
    },
    placement,
    middleware: [
      ...middleware,
      arrowMiddleware ??
        arrow({ element: arrowElement, padding: ARROW_ROUNDED_CORNER_PADDING }, [arrowElement]),
    ],
    whileElementsMounted: autoUpdate,
  });
  useLayoutEffect(() => {
    if (positionReference != null) refs.setPositionReference(positionReference);
  }, [positionReference, refs]);
  const { setReference, setFloating } = useFloatingSetters(refs);
  const mergedTriggerRef = useMergeRefs<HTMLButtonElement>([setReference, triggerRef]);
  const { getReferenceProps, getFloatingProps } = useInteractions([
    useClick(context, { enabled: opensOnTrigger }),
    useDismiss(context, { capture: { escapeKey: closesOnEscapeFirst } }),
    useRole(context, role === 'alert' ? { enabled: false } : { role }),
  ]);
  return {
    open,
    /** Spread last, so that no prop of the trigger's own replaces these. */
    triggerProps: getReferenceProps({ ref: mergedTriggerRef }),
    floatingProps: getFloatingProps({
      ref: setFloating,
      style: floatingStyles,
      ...(role === 'alert' && { role }),
    }),
    arrow: hasArrow
      ? {
          ref: setArrowElement,
          boxSide: getSide(finalPlacement),
          x: middlewareData.arrow?.x,
          y: middlewareData.arrow?.y,
        }
      : null,
    update,
    context,
  };
};

export type PopoverState = ReturnType<typeof usePopover>;
