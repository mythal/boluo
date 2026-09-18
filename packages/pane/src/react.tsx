export { PaneColumnFrame, PaneViewport, useRevealPane } from './layout';
import {
  createContext,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { PaneSurface } from './PaneSurface';
import type { PaneResizeCommand } from './sizing';
export type { PaneResizeCommand } from './sizing';
import type { PaneDragSource, PaneDropTarget } from './drag';
import { getPaneDropTarget, getPaneDropIndicator, type PaneDragRects } from './drag-geometry';
import type {
  PaneColumn,
  PaneColumnId,
  PaneId,
  PaneInstance,
  PaneWorkspace,
} from './workspace.types';

export interface PaneDragContextValue {
  canDrag: boolean;
  dragSource: PaneDragSource | null;
  onHandlePointerDown?: (source: PaneDragSource, event: ReactPointerEvent<HTMLElement>) => void;
}

const defaultPaneDragContext: PaneDragContextValue = {
  canDrag: false,
  dragSource: null,
};

export const PaneDragContext = createContext<PaneDragContextValue>(defaultPaneDragContext);
export const usePaneDrag = () => use(PaneDragContext);

export interface PaneRenderArgs<TTarget> {
  pane: PaneInstance<TTarget>;
  columnId: PaneColumnId;
  tileIndex: number;
  isFocused: boolean;
}

export interface PaneWorkspaceCanvasProps<TTarget> {
  workspace: PaneWorkspace<TTarget>;
  columnLimit: number;
  onFocusPane: (paneId: PaneId) => void;
  onDrop: (source: PaneDragSource, target: PaneDropTarget) => void;
  renderPane: (args: PaneRenderArgs<TTarget>) => ReactNode;
  onResize: (commands: PaneResizeCommand[]) => void;
}

interface DragState extends PaneDragSource {
  pointerId: number;
  focusedElement: HTMLElement | null;
  dropTarget: PaneDropTarget;
  rects: PaneDragRects;
  origin: { x: number; y: number };
  hasMoved: boolean;
}

interface PaneDragControllerArgs {
  visibleColumns: PaneColumn[];
  canDrag: boolean;
  onFocusPane: (paneId: PaneId) => void;
  onDrop: (source: PaneDragSource, target: PaneDropTarget) => void;
}

const usePaneDragController = ({
  visibleColumns,
  canDrag,
  onFocusPane,
  onDrop,
}: PaneDragControllerArgs) => {
  const paneRefs = useRef(new Map<PaneId, HTMLDivElement>());
  const registerPaneRef = useCallback((paneId: PaneId, node: HTMLDivElement | null) => {
    if (node) paneRefs.current.set(paneId, node);
    else paneRefs.current.delete(paneId);
  }, []);
  const pointerPositionRef = useRef<{ x: number; y: number } | null>(null);
  const measureRects = useCallback((): PaneDragRects => {
    const columns = new Map<PaneColumnId, DOMRect>();
    const panes = new Map<PaneId, DOMRect>();
    paneRefs.current.forEach((node, id) => panes.set(id, node.getBoundingClientRect()));
    for (const column of visibleColumns) {
      const first = panes.get(column.tiles[0]?.paneId ?? '');
      const last = panes.get(column.tiles.at(-1)?.paneId ?? '');
      if (first && last)
        columns.set(
          column.id,
          new DOMRect(first.left, first.top, first.width, last.bottom - first.top),
        );
    }
    return { columns, panes };
  }, [visibleColumns]);

  const [dragState, setDragState] = useState<DragState | null>(null);
  const dragStateRef = useRef<DragState | null>(null);

  const handlePointerDown = useCallback(
    (source: PaneDragSource, event: ReactPointerEvent<HTMLElement>) => {
      if (!canDrag || event.button !== 0) return;
      const rects = measureRects();
      if (!rects.columns.has(source.columnId)) return;
      const pointerId = event.pointerId;
      const pointer = { x: event.clientX, y: event.clientY };
      pointerPositionRef.current = pointer;
      const nextState: DragState = {
        ...source,
        pointerId,
        focusedElement:
          document.activeElement instanceof HTMLElement &&
          paneRefs.current.get(source.paneId)?.contains(document.activeElement)
            ? document.activeElement
            : null,
        rects,
        origin: pointer,
        dropTarget: getPaneDropTarget(pointer.x, pointer.y, visibleColumns, rects, source, pointer),
        hasMoved: false,
      };
      onFocusPane(source.paneId);
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture?.(pointerId);
      dragStateRef.current = nextState;
      setDragState(nextState);
    },
    [canDrag, measureRects, onFocusPane, visibleColumns],
  );

  const isDragging = dragState != null;

  const updateDragStateWithPointer = useCallback(
    (
      pointer: { x: number; y: number } | null,
      markMoved: boolean,
      overrideRects?: PaneDragRects,
    ) => {
      if (!pointer) return;
      setDragState((previous) => {
        if (!previous) return previous;
        const rects = overrideRects ?? previous.rects;
        const nextState = {
          ...previous,
          rects,
          dropTarget: getPaneDropTarget(
            pointer.x,
            pointer.y,
            visibleColumns,
            rects,
            previous,
            previous.origin,
          ),
          hasMoved:
            previous.hasMoved ||
            (markMoved &&
              Math.hypot(pointer.x - previous.origin.x, pointer.y - previous.origin.y) >= 4),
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
      const pointer = { x: event.clientX, y: event.clientY };
      pointerPositionRef.current = pointer;
      updateDragStateWithPointer(pointer, true);
      event.preventDefault();
    };
    const handleUp = (event: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state || event.pointerId !== state.pointerId) return;
      event.preventDefault();
      setDragState(null);
      dragStateRef.current = null;
      pointerPositionRef.current = null;
      if (!state.hasMoved || event.type === 'pointercancel') return;
      onDrop(state, state.dropTarget);
      const focusedElement = state.focusedElement;
      if (focusedElement)
        requestAnimationFrame(() => {
          if (focusedElement.isConnected && document.activeElement === document.body)
            focusedElement.focus({ preventScroll: true });
        });
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [isDragging, onDrop, updateDragStateWithPointer]);

  useEffect(() => {
    if (!isDragging) return;
    const handleViewportChange = () => {
      const rects = measureRects();
      updateDragStateWithPointer(pointerPositionRef.current, false, rects);
    };
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);
    return () => {
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, [isDragging, measureRects, updateDragStateWithPointer]);

  const indicator = useMemo(
    () =>
      dragState?.hasMoved
        ? getPaneDropIndicator(dragState.dropTarget, visibleColumns, dragState.rects)
        : null,
    [dragState, visibleColumns],
  );

  const activePaneId = dragState?.paneId;
  const activeColumnId = dragState?.columnId;
  const dragSource = useMemo<PaneDragSource | null>(
    () =>
      activePaneId == null || activeColumnId == null
        ? null
        : { paneId: activePaneId, columnId: activeColumnId },
    [activeColumnId, activePaneId],
  );
  const dragContextValue = useMemo<PaneDragContextValue>(
    () => ({ canDrag, dragSource, onHandlePointerDown: handlePointerDown }),
    [canDrag, dragSource, handlePointerDown],
  );

  return { dragContextValue, indicator, registerPaneRef };
};

export const PaneWorkspaceCanvas = <TTarget,>({
  workspace,
  columnLimit,
  onFocusPane,
  onDrop,
  onResize,
  renderPane,
}: PaneWorkspaceCanvasProps<TTarget>) => {
  const visibleColumns = useMemo(
    () => workspace.columns.slice(0, columnLimit),
    [columnLimit, workspace.columns],
  );
  const draggablePaneCount = useMemo(
    () => visibleColumns.reduce((count, column) => count + column.tiles.length, 0),
    [visibleColumns],
  );
  const { dragContextValue, indicator, registerPaneRef } = usePaneDragController({
    visibleColumns,
    canDrag: draggablePaneCount > 1,
    onFocusPane,
    onDrop,
  });

  return (
    <PaneDragContext value={dragContextValue}>
      <PaneSurface
        workspace={workspace}
        columns={visibleColumns}
        registerPaneRef={registerPaneRef}
        onFocusPane={onFocusPane}
        onResize={onResize}
        renderPane={renderPane}
      />
      {indicator
        ? createPortal(
            <div
              className="bg-brand-strong pointer-events-none fixed z-50 rounded-sm"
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
