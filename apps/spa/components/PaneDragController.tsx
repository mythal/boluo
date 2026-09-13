import { type FC, type ReactNode, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { PaneDragContext } from '../hooks/usePaneDrag';
import { useSetAtom } from 'jotai';
import { paneWorkspaceCommandsAtom } from '../state/view.atoms';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type PaneDragContextValue } from '../hooks/usePaneDrag';
import type { PaneColumn, PaneColumnId } from '../state/pane-workspace.types';
import {
  planPaneDropCommands,
  type PaneDragSource,
  type PaneDropTarget,
} from '../state/pane-workspace-actions';

interface DragState extends PaneDragSource {
  pointerId: number;
  dropTarget: PaneDropTarget;
  rects: Map<PaneColumnId, DOMRect>;
  hasMoved: boolean;
}

interface PaneDragIndicator {
  left: number;
  top: number;
  height: number;
  width: number;
  kind: 'column-gap' | 'tile-gap';
}

interface Args {
  visibleColumns: PaneColumn[];
  columnLimit: number;
  canDrag: boolean;
}

const getDropIndex = (
  pointerX: number,
  columnIds: PaneColumnId[],
  rects: Map<PaneColumnId, DOMRect>,
) => {
  const orderedRects = columnIds
    .map((columnId) => rects.get(columnId))
    .map((rect, index) => ({ rect, index }))
    .filter(
      (item): item is { rect: DOMRect; index: number } =>
        item.rect !== undefined && item.rect !== null,
    );
  for (const { rect, index } of orderedRects) {
    const mid = rect.left + rect.width / 2;
    if (pointerX < mid) return index;
  }
  return orderedRects.length;
};

const inTileDropZone = (x: number, y: number, rect: DOMRect) => {
  const inHorizontalBand = x >= rect.left + rect.width * 0.2 && x <= rect.right - rect.width * 0.2;
  const inLowerBand = y >= rect.top + rect.height * 0.55 && y <= rect.bottom;
  return inHorizontalBand && inLowerBand;
};

const getDropTarget = (
  x: number,
  y: number,
  columns: PaneColumn[],
  rects: Map<PaneColumnId, DOMRect>,
  draggedColumnId: PaneColumnId,
  dragKind: PaneDragSource['kind'],
): PaneDropTarget => {
  const draggedRect = rects.get(draggedColumnId);
  if (dragKind === 'tile' && draggedRect && inTileDropZone(x, y, draggedRect)) {
    return { kind: 'none' };
  }
  for (const column of columns) {
    if (column.id === draggedColumnId) continue;
    if (column.tiles.length > 1) continue;
    const rect = rects.get(column.id);
    if (!rect) continue;
    // Restrict vertical drops to the lower center so horizontal reordering remains easy.
    if (inTileDropZone(x, y, rect)) {
      return { kind: 'tile-gap', columnId: column.id, index: 1 };
    }
  }
  const index = getDropIndex(
    x,
    columns.map((column) => column.id),
    rects,
  );
  return { kind: 'column-gap', index };
};

const usePaneDragController = ({ visibleColumns, columnLimit, canDrag }: Args) => {
  const dispatch = useSetAtom(paneWorkspaceCommandsAtom);
  const columnRefs = useRef(new Map<PaneColumnId, HTMLDivElement | null>());
  const pointerPositionRef = useRef<{ x: number; y: number } | null>(null);
  const registerColumnRef = useCallback((columnId: PaneColumnId, node: HTMLDivElement | null) => {
    if (node) {
      columnRefs.current.set(columnId, node);
    } else {
      columnRefs.current.delete(columnId);
    }
  }, []);
  const measureColumnRects = useCallback(() => {
    const rects = new Map<PaneColumnId, DOMRect>();
    columnRefs.current.forEach((node, columnId) => {
      if (node) {
        rects.set(columnId, node.getBoundingClientRect());
      }
    });
    return rects;
  }, []);

  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragStateRef = useRef<DragState | null>(null);

  const handlePointerDown = useCallback(
    (source: PaneDragSource, event: React.PointerEvent<HTMLElement>) => {
      if (!canDrag) return;
      const rects = measureColumnRects();
      if (!rects.has(source.columnId)) return;
      const pointerId = event.pointerId;
      const x = event.clientX;
      const y = event.clientY;
      pointerPositionRef.current = { x, y };
      const dropTarget = getDropTarget(
        x,
        y,
        visibleColumns,
        rects,
        source.columnId,
        source.kind,
      );
      const nextState: DragState = {
        ...source,
        pointerId,
        rects,
        dropTarget,
        hasMoved: false,
      };
      dispatch((workspace) =>
        workspace.panes[source.paneId]
          ? [{ type: 'FOCUS_PANE', paneId: source.paneId }]
          : null,
      );
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture?.(pointerId);
      dragStateRef.current = nextState;
      setDragState(nextState);
    },
    [canDrag, dispatch, measureColumnRects, visibleColumns],
  );

  const isDragging = dragState != null;

  const updateDragStateWithPointer = useCallback(
    (
      pointer: { x: number; y: number } | null,
      markMoved: boolean,
      overrideRects?: Map<PaneColumnId, DOMRect>,
    ) => {
      if (!pointer) return;
      setDragState((prev) => {
        if (!prev) return prev;
        const rects = overrideRects ?? prev.rects;
        const dropTarget = getDropTarget(
          pointer.x,
          pointer.y,
          visibleColumns,
          rects,
          prev.columnId,
          prev.kind,
        );
        const nextState = {
          ...prev,
          rects,
          dropTarget,
          hasMoved: markMoved ? true : prev.hasMoved,
        };
        dragStateRef.current = nextState;
        return nextState;
      });
    },
    [visibleColumns],
  );

  useEffect(() => {
    if (!isDragging) return;
    const handleMove = (event: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state || event.pointerId !== state.pointerId) return;
      const x = event.clientX;
      const y = event.clientY;
      pointerPositionRef.current = { x, y };
      updateDragStateWithPointer({ x, y }, true);
      event.preventDefault();
    };
    const handleUp = (event: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state || event.pointerId !== state.pointerId) return;
      event.preventDefault();
      setDragState(null);
      dragStateRef.current = null;
      pointerPositionRef.current = null;
      if (state.kind === 'tile' && !state.hasMoved) return;
      dispatch((workspace) =>
        planPaneDropCommands(workspace, state, state.dropTarget, columnLimit),
      );
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [columnLimit, dispatch, isDragging, updateDragStateWithPointer]);

  useEffect(() => {
    if (!isDragging) return;
    const handleViewportChange = () => {
      const rects = measureColumnRects();
      updateDragStateWithPointer(pointerPositionRef.current, false, rects);
    };
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);
    return () => {
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, [isDragging, measureColumnRects, updateDragStateWithPointer]);

  const indicator = useMemo<PaneDragIndicator | null>(() => {
    if (!dragState) return null;
    if (dragState.kind === 'tile' && !dragState.hasMoved) return null;
    const dropTarget = dragState.dropTarget;
    if (dropTarget.kind === 'none') return null;
    const rects = dragState.rects;
    const visibleColumnIds = visibleColumns.map((column) => column.id);
    if (dropTarget.kind === 'column-gap') {
      if (visibleColumnIds.length === 0) return null;
      const fromIndex = visibleColumnIds.indexOf(dragState.columnId);
      if (fromIndex !== -1 && dragState.kind === 'column') {
        if (dropTarget.index === fromIndex || dropTarget.index === fromIndex + 1) {
          return null;
        }
      }
      const rectList = visibleColumnIds
        .map((columnId) => rects.get(columnId))
        .filter((rect): rect is DOMRect => !!rect);
      if (rectList.length === 0) return null;
      const top = Math.min(...rectList.map((rect) => rect.top));
      const bottom = Math.max(...rectList.map((rect) => rect.bottom));
      const left = (() => {
        if (dropTarget.index <= 0) {
          const firstRect = rects.get(visibleColumnIds[0]!);
          return firstRect ? firstRect.left : null;
        }
        if (dropTarget.index >= visibleColumnIds.length) {
          const lastRect = rects.get(visibleColumnIds[visibleColumnIds.length - 1]!);
          return lastRect ? lastRect.right : null;
        }
        const prevRect = rects.get(visibleColumnIds[dropTarget.index - 1]!);
        return prevRect ? prevRect.right : null;
      })();
      if (left == null) return null;
      return { top, height: bottom - top, left, width: 8, kind: 'column-gap' };
    }
    const rect = rects.get(dropTarget.columnId);
    if (!rect) return null;
    const halfHeight = rect.height / 2;
    return {
      top: rect.top + halfHeight,
      height: halfHeight,
      left: rect.left,
      width: rect.width,
      kind: 'tile-gap',
    };
  }, [dragState, visibleColumns]);

  // Pointer movement should not rerender every drag-context consumer.
  const activeDragKind = dragState?.kind;
  const activePaneId = dragState?.paneId;
  const activeColumnId = dragState?.columnId;
  const dragSource = useMemo<PaneDragSource | null>(
    () =>
      activeDragKind == null || activePaneId == null || activeColumnId == null
        ? null
        : {
            kind: activeDragKind,
            paneId: activePaneId,
            columnId: activeColumnId,
          },
    [activeColumnId, activeDragKind, activePaneId],
  );
  const dragContextValue = useMemo<PaneDragContextValue>(
    () => ({
      canDrag,
      dragSource,
      onHandlePointerDown: handlePointerDown,
      registerColumnRef,
    }),
    [canDrag, dragSource, handlePointerDown, registerColumnRef],
  );

  return { dragContextValue, indicator };
};

interface Props {
  children: ReactNode;
  visibleColumns: PaneColumn[];
  columnLimit: number;
}

export const PaneDragController: FC<Props> = ({ children, visibleColumns, columnLimit }) => {
  const draggablePaneCount = useMemo(
    () => visibleColumns.reduce((count, column) => count + column.tiles.length, 0),
    [visibleColumns],
  );
  const canDrag = draggablePaneCount > 1;

  const { dragContextValue, indicator } = usePaneDragController({
    visibleColumns,
    columnLimit,
    canDrag,
  });
  return (
    <PaneDragContext value={dragContextValue}>
      {children}
      {indicator
        ? createPortal(
            <div
              className={`bg-brand-strong/40 pointer-events-none fixed ${indicator.kind === 'column-gap' ? '-translate-x-1/2' : 'rounded-sm'}`}
              style={{
                left: indicator.left,
                top: indicator.top,
                height: indicator.height,
                width: indicator.width,
              }}
            />,
            document.body,
          )
        : null}
    </PaneDragContext>
  );
};
