import {
  autoUpdate,
  flip,
  type Middleware,
  offset,
  type OpenChangeReason,
  type Placement,
  shift,
  size,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useMergeRefs,
  useRole,
} from '@floating-ui/react';
import { type Ref, useLayoutEffect } from 'react';
import { FLOATING_EDGE_PADDING, FLOATING_GAP } from '../floatingGap';
import { useFloatingSetters } from './useFloatingSetters';

const DEFAULT_MIDDLEWARE: readonly Middleware[] = [
  offset(FLOATING_GAP),
  flip({ padding: FLOATING_EDGE_PADDING }),
  shift({ padding: FLOATING_EDGE_PADDING }),
  size({
    padding: FLOATING_EDGE_PADDING,
    apply: ({ availableHeight, elements }) => {
      elements.floating.style.setProperty('--popover-available-height', `${availableHeight}px`);
    },
  }),
];

export interface PopoverOptions {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean, reason?: OpenChangeReason) => void;
  readonly placement?: Placement;
  /** `null` when the content has a role of its own. */
  readonly role?: 'dialog' | 'alertdialog' | 'menu' | null;
  readonly opensOnTrigger?: boolean;
  /** Close before the handlers of the focused element see the key. */
  readonly closesOnEscapeFirst?: boolean;
  readonly triggerRef?: Ref<HTMLButtonElement>;
  /** Where the popover is placed, when that is not at the trigger. */
  readonly positionReference?: HTMLElement | null;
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
  middleware = DEFAULT_MIDDLEWARE,
  nodeId,
}: PopoverOptions) => {
  const { refs, floatingStyles, middlewareData, update, context } = useFloating({
    nodeId,
    open,
    onOpenChange: (nextOpen, event, reason) => {
      // Otherwise the same key also closes the pane or the modal around the popover.
      if (!nextOpen && reason === 'escape-key') event?.preventDefault();
      onOpenChange(nextOpen, reason);
    },
    placement,
    middleware: [...middleware],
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
    useRole(context, { enabled: role != null, role: role ?? undefined }),
  ]);
  return {
    open,
    /** Spread last, so that no prop of the trigger's own replaces these. */
    triggerProps: getReferenceProps({ ref: mergedTriggerRef }),
    floatingProps: getFloatingProps({ ref: setFloating, style: floatingStyles }),
    middlewareData,
    update,
    context,
  };
};

export type PopoverState = ReturnType<typeof usePopover>;
