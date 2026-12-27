import {
  FloatingFocusManager,
  FloatingPortal,
  type Middleware,
  type Placement,
  autoUpdate,
  flip,
  offset,
  shift,
  useClick,
  useDismiss,
  useFloating,
  useInteractions,
  useMergeRefs,
  useRole,
} from '@floating-ui/react';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { type FC, type ReactNode, type Ref, useLayoutEffect, useState } from 'react';

const DEFAULT_MIDDLEWARE: readonly Middleware[] = [
  offset(6),
  flip({ padding: 8 }),
  shift({ padding: 8 }),
];

interface EditorMenuOptions {
  readonly placement: Placement;
  readonly returnFocusToEditor: (() => void) | undefined;
  /** Not called by `close`. */
  readonly onOpenChange?: (open: boolean) => void;
  readonly disabled?: boolean;
  readonly triggerRef?: Ref<HTMLButtonElement>;
  readonly positionReference?: HTMLElement | null;
  readonly middleware?: readonly Middleware[];
  readonly nodeId?: string;
}

export const useEditorMenu = ({
  placement,
  returnFocusToEditor,
  onOpenChange,
  disabled = false,
  triggerRef,
  positionReference,
  middleware = DEFAULT_MIDDLEWARE,
  nodeId,
}: EditorMenuOptions) => {
  const [openState, setOpen] = useState(false);
  const open = openState && !disabled;
  const close = () => {
    setOpen(false);
    returnFocusToEditor?.();
  };
  const { refs, floatingStyles, middlewareData, update, context } = useFloating({
    nodeId,
    open,
    onOpenChange: (next, _event, reason) => {
      onOpenChange?.(next);
      const focusMovedElsewhere = reason === 'focus-out';
      if (next) setOpen(true);
      else if (focusMovedElsewhere) setOpen(false);
      else close();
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
    useClick(context, { enabled: !disabled }),
    useDismiss(context),
    useRole(context, { role: 'dialog' }),
  ]);
  return {
    open,
    close,
    /** Spread last, so that no prop of the trigger's own replaces these. */
    triggerProps: getReferenceProps({ ref: mergedTriggerRef }),
    floatingProps: getFloatingProps({ ref: setFloating, style: floatingStyles }),
    middlewareData,
    update,
    context,
  };
};

interface EditorMenuProps {
  readonly menu: ReturnType<typeof useEditorMenu>;
  readonly label?: string;
  readonly className?: string;
  readonly children: ReactNode;
}

export const EditorMenu: FC<EditorMenuProps> = ({ menu, label, className, children }) => (
  <FloatingPortal>
    <FloatingFocusManager context={menu.context} modal={false} returnFocus={false}>
      <FloatingBox aria-label={label} className={className} {...menu.floatingProps}>
        {children}
      </FloatingBox>
    </FloatingFocusManager>
  </FloatingPortal>
);
