import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import {
  autoUpdate,
  flip,
  FloatingPortal,
  offset,
  type Placement,
  shift,
  size,
  useFloating,
} from '@floating-ui/react';
import clsx from 'clsx';
import { type CSSProperties, type FC, type ReactNode, type RefObject, useEffect } from 'react';
import { useVirtualKeybroadChange } from '../../hooks/useVirtualKeybroadChange';
import { keepTextBoxFocused } from './keepTextBoxFocused';

interface Options {
  open: boolean;
  placement: Placement;
  gapPx: number;
}

export const useComposePopover = ({ open, placement, gapPx }: Options) => {
  const { refs, floatingStyles, update, isPositioned } = useFloating({
    open,
    placement,
    middleware: [
      offset(gapPx),
      flip(),
      shift({ padding: 8 }),
      size({
        padding: 8,
        apply: ({ availableHeight, elements }) => {
          elements.floating.style.maxHeight = `${availableHeight}px`;
        },
      }),
    ],
    whileElementsMounted: autoUpdate,
  });
  const { setReference, setFloating } = useFloatingSetters(refs);
  useVirtualKeybroadChange(update);
  return { setReference, setFloating, floatingStyles, isPositioned };
};

export const useTextAreaPopover = (open: boolean, anchorRef: RefObject<HTMLElement | null>) => {
  const { setReference, ...popover } = useComposePopover({
    open,
    placement: 'top-start',
    gapPx: 6,
  });
  useEffect(() => {
    setReference(anchorRef.current);
  }, [anchorRef, setReference]);
  return popover;
};

interface Props {
  setFloating: (element: HTMLElement | null) => void;
  floatingStyles: CSSProperties;
  isPositioned: boolean;
  groupLabel?: string;
  className: string;
  children: ReactNode;
}

export const ComposePopover: FC<Props> = ({
  setFloating,
  floatingStyles,
  isPositioned,
  groupLabel,
  className,
  children,
}) => (
  <FloatingPortal>
    <div
      ref={setFloating}
      role={groupLabel == null ? undefined : 'group'}
      aria-label={groupLabel}
      style={{ ...floatingStyles, visibility: isPositioned ? 'visible' : 'hidden' }}
      className={clsx(
        'bg-surface-unit z-overlay flex overflow-y-auto overscroll-contain border px-3 py-2',
        className,
      )}
      onPointerDown={(event) => event.stopPropagation()}
      onMouseDown={keepTextBoxFocused}
    >
      {children}
    </div>
  </FloatingPortal>
);
