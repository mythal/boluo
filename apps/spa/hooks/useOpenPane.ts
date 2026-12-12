import { atom, useAtomValue, useSetAtom, useStore } from 'jotai';
import { useCallback, useMemo } from 'react';
import { useIsMobileViewport } from '../breakpoint';
import { getPaneIdentityKey } from '../state/pane-specs';
import { canDuplicatePane, resolveFallbackCanvasSize } from '../state/panes';
import { openWorkspacePanesAtom, paneCanvasSizeAtom, paneWorkspaceAtom } from '../state/view.atoms';
import { usePaneSlotContext } from '../state/view.context';
import type { CanvasSize, PaneData, PanePlacement, PaneSlot } from '../state/view.types';

export const useIsPaneOpen = (pane: PaneData): boolean => {
  const paneKey = getPaneIdentityKey(pane);
  const isOpenAtom = useMemo(
    () => atom((get) => get(openWorkspacePanesAtom).some((p) => getPaneIdentityKey(p) === paneKey)),
    [paneKey],
  );
  return useAtomValue(isOpenAtom);
};

export const useReplacePane = () => {
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const { slot: currentSlot, instanceId } = usePaneSlotContext();

  return useCallback(
    (pane: PaneData) => {
      if (currentSlot == null) return;
      dispatch({
        type: 'REPLACE_SLOT',
        slot: currentSlot,
        pane,
        ...(instanceId != null ? { expectedInstanceId: instanceId } : {}),
      });
    },
    [currentSlot, dispatch, instanceId],
  );
};

/** Returns a stable getter for the measured pane canvas, so handlers need not depend on it. */
export const useGetPaneCanvasSize = (): (() => CanvasSize) => {
  const store = useStore();
  const isMobile = useIsMobileViewport();
  return useCallback(
    () => store.get(paneCanvasSizeAtom) ?? resolveFallbackCanvasSize(isMobile),
    [isMobile, store],
  );
};

const useDispatchOpenPane = () => {
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const isMobile = useIsMobileViewport();
  const getCanvasSize = useGetPaneCanvasSize();

  return useCallback(
    (pane: PaneData, placement: PanePlacement, sourceSlot: PaneSlot | null, toggle = false) => {
      const canvasSize = getCanvasSize();
      dispatch({
        type: 'OPEN_PANE',
        pane,
        placement,
        interaction: toggle ? 'toggle' : 'focus',
        sourceSlot,
        canvas: {
          isMobile,
          width: canvasSize.width,
          height: canvasSize.height,
        },
      });
    },
    [dispatch, getCanvasSize, isMobile],
  );
};

export const useOpenPane = () => {
  const { slot: currentSlot } = usePaneSlotContext();
  const openPane = useDispatchOpenPane();

  return useCallback(
    (pane: PaneData, placement: PanePlacement = 'auto', options?: { toggle?: boolean }) => {
      openPane(pane, placement, currentSlot, options?.toggle);
    },
    [currentSlot, openPane],
  );
};

type DuplicateDirection = 'horizontal' | 'vertical';

const DUPLICATE_PLACEMENTS = {
  horizontal: { kind: 'new-column', duplicate: true },
  vertical: { kind: 'split-below', ratio: 0.5, duplicate: true },
} as const satisfies Record<DuplicateDirection, PanePlacement>;

const useDuplicatePane = () => {
  const openPane = useDispatchOpenPane();

  return useCallback(
    (
      pane: PaneData,
      sourceSlot: PaneSlot,
      direction: DuplicateDirection,
      options?: { toggle?: boolean },
    ) => {
      openPane(pane, DUPLICATE_PLACEMENTS[direction], sourceSlot, options?.toggle);
    },
    [openPane],
  );
};

interface PaneSplitActions {
  onSplitHorizontally?: () => void;
  onSplitVertically?: () => void;
}

const isBottomSlot = (slot: PaneSlot): boolean =>
  slot.kind === 'main-bottom' || (slot.kind === 'column' && slot.position === 'bottom');

export const usePaneSplitActions = (
  pane: PaneData | null,
  sourceSlot: PaneSlot,
  options?: { toggle?: boolean },
): PaneSplitActions => {
  const duplicatePane = useDuplicatePane();
  const toggle = options?.toggle ?? false;
  const slotKind = sourceSlot.kind;
  const columnId = slotKind === 'column' ? sourceSlot.columnId : null;
  const position = slotKind === 'column' ? sourceSlot.position : null;
  const floatId = slotKind === 'floating' ? sourceSlot.floatId : null;

  return useMemo(() => {
    if (pane == null || !canDuplicatePane(pane)) return {};
    const slot: PaneSlot =
      slotKind === 'column'
        ? { kind: 'column', columnId: columnId!, position: position! }
        : slotKind === 'floating'
          ? { kind: 'floating', floatId: floatId! }
          : { kind: slotKind };
    return {
      onSplitHorizontally: () => duplicatePane(pane, slot, 'horizontal', { toggle }),
      onSplitVertically: isBottomSlot(slot)
        ? undefined
        : () => duplicatePane(pane, slot, 'vertical', { toggle }),
    };
  }, [columnId, duplicatePane, floatId, pane, position, slotKind, toggle]);
};
