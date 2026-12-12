import { useWindowPointerSession } from '@boluo/hooks/useWindowPointerSession';
import GripVertical from '@boluo/icons/GripVertical';
import PanelRight from '@boluo/icons/PanelRight';
import SplitVertical from '@boluo/icons/SplitVertical';
import Icon from '@boluo/ui/Icon';
import { clamp } from '@boluo/utils/number';
import clsx from 'clsx';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import {
  type FC,
  memo,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { FormattedMessage, useIntl } from 'react-intl';
import { useGetPaneCanvasSize, usePaneSplitActions } from '../../hooks/useOpenPane';
import {
  countLayoutVisiblePanes,
  getColumnBottomNode,
  getColumnSizeSpec,
  getColumnTopNode,
  getTiledColumnMaxWidth,
  getTiledColumnWidth,
} from '../../state/panes';
import { effectiveFocusSlotAtom, paneWorkspaceAtom } from '../../state/view.atoms';
import type {
  ColumnId,
  PaneColumnPosition,
  PaneData,
  PaneNode,
  PaneSlot,
  TiledColumn,
  TiledDropTarget,
  TiledLayout,
} from '../../state/view.types';
import { PaneView } from '../PaneSwitch';
import { SidebarToggleButton } from '../sidebar/SidebarToggleButton';
import { PaneFrameContext, type PaneFrameContextValue } from './PaneFrameContext';
import { PaneLayoutMenu } from './PaneLayoutMenu';
import { PaneTitleLabel, PaneTitleMeta } from './PaneTitleMeta';
import { PaneTooltip } from './PaneTooltip';
import { VerticalSplitView } from './VerticalSplitView';

const AUTO_GROW_EDGE_ZONE = 28;
const AUTO_GROW_MAX_PX_PER_SEC = 540;
const STRIP_EDGE_PADDING_PX = 5;
const NEIGHBOR_PEEK_PX = 48;

const reducedMotionQuery =
  typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
const prefersReducedMotion = (): boolean => reducedMotionQuery?.matches ?? false;

interface ColumnResizeState {
  columnId: ColumnId;
  atBound: 'min' | 'max' | null;
}

interface ColumnDragPreview {
  columnId: ColumnId;
  position: PaneColumnPosition;
  rects: Map<ColumnId, DOMRect>;
  dropTarget: TiledDropTarget;
}

interface CardSnapshot {
  pane: PaneData;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface ExitingCardGhost extends CardSnapshot {
  id: string;
}

const isSameDropTarget = (a: TiledDropTarget, b: TiledDropTarget): boolean => {
  switch (a.kind) {
    case 'none':
      return b.kind === 'none';
    case 'insert':
      return b.kind === 'insert' && a.index === b.index;
    case 'split-below':
      return b.kind === 'split-below' && a.targetColumnId === b.targetColumnId;
  }
};

interface TiledFlash {
  instanceId: string;
  seq: number;
  settle: boolean;
}

const useNodeRegister = <K, E extends HTMLElement>(nodesRef: RefObject<Map<K, E>>) =>
  useCallback(
    (key: K, node: E | null) => {
      if (node) {
        nodesRef.current.set(key, node);
      } else {
        nodesRef.current.delete(key);
      }
    },
    [nodesRef],
  );

interface TiledColumnTabProps {
  registerNode: (columnId: ColumnId, node: HTMLButtonElement | null) => void;
  column: TiledColumn;
  isVisible: boolean;
  isFocused: boolean;
  onJump: (columnId: ColumnId) => void;
}

const TiledColumnTab: FC<TiledColumnTabProps> = memo(
  ({ registerNode, column, isVisible, isFocused, onJump }) => {
    const ref = useCallback(
      (node: HTMLButtonElement | null) => registerNode(column.id, node),
      [column.id, registerNode],
    );
    const topNode = getColumnTopNode(column);
    const hasBottom = column.body.kind === 'split';
    const [entering, setEntering] = useState(() => !prefersReducedMotion());

    return (
      <PaneTitleMeta pane={topNode.data}>
        {(meta) => (
          <button
            ref={ref}
            type="button"
            onClick={() => onJump(column.id)}
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) setEntering(false);
            }}
            title={meta.title}
            className={clsx(
              'text-2xs inline-flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded-sm border px-1.5 leading-normal transition-colors',
              entering && 'animate-tiled-tab-in',
              isFocused
                ? 'bg-pane-bg border-border-focus text-text-primary font-medium'
                : isVisible
                  ? 'bg-pane-bg/85 text-text-secondary hover:bg-pane-bg hover:text-text-primary border-transparent'
                  : 'border-border-default/60 text-text-muted hover:bg-pane-bg/60 hover:text-text-primary bg-transparent opacity-80 hover:opacity-100',
            )}
          >
            <span className="text-text-muted inline-flex h-3 w-3 shrink-0 items-center justify-center [&>svg]:h-3 [&>svg]:w-3">
              {meta.icon}
            </span>
            <span className="max-w-28 truncate">{meta.title}</span>
            {hasBottom && (
              <span data-split-indicator className="text-text-muted inline-flex shrink-0">
                <Icon icon={SplitVertical} noStrut className="h-2.5 w-2.5" />
              </span>
            )}
          </button>
        )}
      </PaneTitleMeta>
    );
  },
);
TiledColumnTab.displayName = 'TiledColumnTab';

interface TiledCardSlotProps {
  registerNode: (instanceId: string, node: HTMLDivElement | null) => void;
  node: PaneNode;
  columnId: ColumnId;
  position: PaneColumnPosition;
  focused: boolean;
  canDrag: boolean;
  isDragging: boolean;
  flash: TiledFlash | null;
  onSettleEnd: (seq: number) => void;
  onFlashEnd: (seq: number) => void;
  resizeState?: 'hover' | 'active' | 'bound';
  onCloseSlot: (columnId: ColumnId, position: PaneColumnPosition, instanceId: string) => void;
  onFloat: (columnId: ColumnId, position: PaneColumnPosition) => void;
  onCollapseToPill: (columnId: ColumnId, position: PaneColumnPosition) => void;
  onCloseOtherColumns?: (columnId: ColumnId) => void;
  onSwapSlots?: (columnId: ColumnId) => void;
  onDetachBottom?: (columnId: ColumnId) => void;
  onDragHandlePointerDown: (
    e: PointerEvent<HTMLButtonElement>,
    columnId: ColumnId,
    position: PaneColumnPosition,
  ) => void;
}

const TiledCardSlot: FC<TiledCardSlotProps> = memo(
  ({
    registerNode,
    node,
    columnId,
    position,
    focused,
    canDrag,
    isDragging,
    flash,
    onSettleEnd,
    onFlashEnd,
    resizeState,
    onCloseSlot,
    onFloat,
    onCollapseToPill,
    onCloseOtherColumns,
    onSwapSlots,
    onDetachBottom,
    onDragHandlePointerDown,
  }) => {
    const intl = useIntl();
    const isBottom = position === 'bottom';
    const [entering, setEntering] = useState(() => !prefersReducedMotion());
    const [mountFlashDone, setMountFlashDone] = useState(() => !focused || prefersReducedMotion());

    const handleClose = useCallback(
      () => onCloseSlot(columnId, position, node.instanceId),
      [columnId, node.instanceId, onCloseSlot, position],
    );
    const handleFloat = useCallback(
      () => onFloat(columnId, position),
      [columnId, onFloat, position],
    );
    const handleCollapseToPill = useCallback(
      () => onCollapseToPill(columnId, position),
      [columnId, onCollapseToPill, position],
    );
    const handleCloseOthers = useCallback(
      () => onCloseOtherColumns?.(columnId),
      [columnId, onCloseOtherColumns],
    );
    const ref = useCallback(
      (el: HTMLDivElement | null) => registerNode(node.instanceId, el),
      [node.instanceId, registerNode],
    );
    const slot = useMemo<PaneSlot>(
      () => ({ kind: 'column', columnId, position }),
      [columnId, position],
    );
    const split = usePaneSplitActions(node.data, slot);
    const handleSwap = useCallback(() => onSwapSlots?.(columnId), [columnId, onSwapSlots]);
    const handleDetach = useCallback(() => onDetachBottom?.(columnId), [columnId, onDetachBottom]);
    const handleDragPointerDown = useCallback(
      (e: PointerEvent<HTMLButtonElement>) => onDragHandlePointerDown(e, columnId, position),
      [columnId, onDragHandlePointerDown, position],
    );

    const frameContext = useMemo<PaneFrameContextValue>(
      () => ({
        onClose: handleClose,
        showTopFocusLine: false,
        headerLeading: canDrag ? (
          <PaneTooltip
            label={intl.formatMessage({ defaultMessage: 'Move Pane' })}
            disabled={isDragging}
          >
            <button
              type="button"
              onPointerDown={handleDragPointerDown}
              aria-label={intl.formatMessage({ defaultMessage: 'Move Pane' })}
              className="text-text-subtle hover:text-text-primary hover:bg-surface-interactive-hover -ml-0.5 inline-flex h-6 w-5 shrink-0 cursor-grab items-center justify-center rounded-sm active:cursor-grabbing"
            >
              <Icon icon={GripVertical} className="h-3.5 w-3.5" />
            </button>
          </PaneTooltip>
        ) : undefined,
        headerTrailing: (
          <PaneLayoutMenu
            onFloat={handleFloat}
            onCollapseToPill={handleCollapseToPill}
            onSwapVertical={isBottom && onSwapSlots ? handleSwap : undefined}
            onDetachBottom={isBottom && onDetachBottom ? handleDetach : undefined}
            {...split}
            onCloseOtherColumns={onCloseOtherColumns ? handleCloseOthers : undefined}
          />
        ),
      }),
      [
        canDrag,
        handleClose,
        handleCloseOthers,
        handleCollapseToPill,
        handleDetach,
        handleDragPointerDown,
        handleFloat,
        handleSwap,
        intl,
        isBottom,
        isDragging,
        onCloseOtherColumns,
        onDetachBottom,
        onSwapSlots,
        split,
      ],
    );

    const flashSeq = flash?.seq ?? 0;
    const settleFlash = flash?.settle ?? false;
    const showSettle = entering || settleFlash;
    const showHighlight = !mountFlashDone || flashSeq > 0;

    return (
      <div
        ref={ref}
        onAnimationEnd={(e) => {
          if (e.target !== e.currentTarget) return;
          if (entering) setEntering(false);
          if (settleFlash && flashSeq > 0) onSettleEnd(flashSeq);
        }}
        className={clsx(
          'bg-pane-bg pane-padding-tiled relative h-full min-h-0 overflow-hidden rounded-sm border shadow-sm transition-colors duration-150',
          showSettle && 'animate-tiled-card-in',
          resizeState === 'bound'
            ? 'border-state-warning-text'
            : resizeState === 'active'
              ? 'border-brand-strong'
              : focused
                ? 'border-border-focus'
                : 'border-border-pane',
          resizeState === 'hover' && 'border-r-brand-strong',
          isDragging && 'opacity-45',
        )}
      >
        <PaneFrameContext value={frameContext}>
          <PaneView key={node.instanceId} node={node} slot={slot} />
        </PaneFrameContext>
        {showHighlight && (
          <span
            key={flashSeq}
            aria-hidden
            onAnimationEnd={() => {
              setMountFlashDone(true);
              if (flashSeq > 0) onFlashEnd(flashSeq);
            }}
            className="animate-tiled-highlight ring-brand-strong/70 z-pane-focus-line pointer-events-none absolute inset-0 rounded-[inherit] ring-2 ring-inset"
          />
        )}
      </div>
    );
  },
);
TiledCardSlot.displayName = 'TiledCardSlot';

const getDropIndex = (
  pointerX: number,
  columnIds: ColumnId[],
  rects: Map<ColumnId, DOMRect>,
): number => {
  const ordered = columnIds
    .map((id, index) => ({ rect: rects.get(id), index }))
    .filter((entry): entry is { rect: DOMRect; index: number } => entry.rect != null);
  for (const { rect, index } of ordered) {
    if (pointerX < rect.left + rect.width / 2) return index;
  }
  return ordered.length;
};

const isInLowerSplitZone = (x: number, y: number, rect: DOMRect): boolean =>
  x >= rect.left + rect.width * 0.2 &&
  x <= rect.right - rect.width * 0.2 &&
  y >= rect.top + rect.height * 0.55 &&
  y <= rect.bottom;

const resolveDropTarget = (
  x: number,
  y: number,
  columns: TiledColumn[],
  rects: Map<ColumnId, DOMRect>,
  draggedColId: ColumnId,
  draggingBottom: boolean,
): TiledDropTarget => {
  const draggedRect = rects.get(draggedColId);
  if (draggingBottom && draggedRect && isInLowerSplitZone(x, y, draggedRect)) {
    return { kind: 'none' };
  }
  for (const col of columns) {
    if (col.id === draggedColId || col.body.kind === 'split') continue;
    const rect = rects.get(col.id);
    if (!rect) continue;
    if (isInLowerSplitZone(x, y, rect)) {
      return { kind: 'split-below', targetColumnId: col.id };
    }
  }
  return {
    kind: 'insert',
    index: getDropIndex(
      x,
      columns.map((c) => c.id),
      rects,
    ),
  };
};

interface Props {
  layout: TiledLayout;
  canvasWidth: number;
}

export const TiledPaneLayout: FC<Props> = ({ layout, canvasWidth }) => {
  const store = useStore();
  const effectiveFocus = useAtomValue(effectiveFocusSlotAtom);
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const getCanvasSize = useGetPaneCanvasSize();
  const startPointerSession = useWindowPointerSession();

  const stripScrollRef = useRef<HTMLDivElement | null>(null);
  const columnNodesRef = useRef(new Map<ColumnId, HTMLDivElement>());
  const cardNodesRef = useRef(new Map<string, HTMLDivElement>());
  const lastCardSnapshotsRef = useRef(new Map<string, CardSnapshot>());
  const tabNodesRef = useRef(new Map<ColumnId, HTMLButtonElement>());
  const registerColumnNode = useNodeRegister(columnNodesRef);
  const registerCardNode = useNodeRegister(cardNodesRef);
  const registerTabNode = useNodeRegister(tabNodesRef);
  const activePointerGestureRef = useRef(false);
  const [visibleColumnIds, setVisibleColumnIds] = useState<Set<ColumnId>>(() => new Set());
  const [exitingGhosts, setExitingGhosts] = useState<ExitingCardGhost[]>([]);
  const [activeFlash, setActiveFlash] = useState<TiledFlash | null>(null);
  const [hoveredResizeColId, setHoveredResizeColId] = useState<ColumnId | null>(null);
  const [resizingColumn, setResizingColumn] = useState<ColumnResizeState | null>(null);
  const [dragPreview, setDragPreview] = useState<ColumnDragPreview | null>(null);

  const columns = layout.columns;
  const visiblePaneCount = useMemo(() => countLayoutVisiblePanes(layout), [layout]);
  const columnWidths = useMemo(
    () => columns.map((col) => getTiledColumnWidth(col, canvasWidth)),
    [canvasWidth, columns],
  );

  const snapshotCardRects = useCallback(() => {
    const strip = stripScrollRef.current;
    if (!strip) return;
    const stripRect = strip.getBoundingClientRect();
    const next = new Map<string, CardSnapshot>();
    for (const col of columns) {
      const topNode = getColumnTopNode(col);
      const bottomNode = getColumnBottomNode(col);
      for (const paneNode of bottomNode ? [topNode, bottomNode] : [topNode]) {
        const el = cardNodesRef.current.get(paneNode.instanceId);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        next.set(paneNode.instanceId, {
          pane: paneNode.data,
          left: Math.round(r.left - stripRect.left),
          top: Math.round(r.top - stripRect.top),
          width: Math.round(r.width),
          height: Math.round(r.height),
        });
      }
    }
    lastCardSnapshotsRef.current = next;
  }, [columns]);

  const recomputeVisibleColumns = useCallback(() => {
    const strip = stripScrollRef.current;
    if (!strip) return;
    const stripRect = strip.getBoundingClientRect();
    const visible = new Set<ColumnId>();
    for (const col of columns) {
      const node = columnNodesRef.current.get(col.id);
      if (!node) continue;
      const r = node.getBoundingClientRect();
      const overlap = Math.min(r.right, stripRect.right) - Math.max(r.left, stripRect.left);
      if (overlap >= Math.min(r.width * 0.4, 100)) {
        visible.add(col.id);
      }
    }
    snapshotCardRects();
    setVisibleColumnIds((prev) => {
      if (prev.size === visible.size && [...prev].every((id) => visible.has(id))) {
        return prev;
      }
      return visible;
    });
  }, [columns, snapshotCardRects]);

  useLayoutEffect(() => {
    const strip = stripScrollRef.current;
    const currentIds = new Set<string>();
    for (const col of columns) {
      currentIds.add(getColumnTopNode(col).instanceId);
      const bottom = getColumnBottomNode(col);
      if (bottom) currentIds.add(bottom.instanceId);
    }

    // Snapshots are refreshed by `recomputeVisibleColumns` once per frame; here we only
    // read them, so column resizes don't force an extra layout pass per pointer move.
    const removedSnapshots = [...lastCardSnapshotsRef.current].filter(
      ([instanceId]) => !currentIds.has(instanceId),
    );
    for (const [instanceId] of removedSnapshots) {
      lastCardSnapshotsRef.current.delete(instanceId);
    }
    if (!strip || removedSnapshots.length === 0 || prefersReducedMotion()) return;

    const stripWidth = strip.clientWidth;
    const removed: ExitingCardGhost[] = removedSnapshots
      .filter(([, snap]) => snap.left + snap.width > 0 && snap.left < stripWidth)
      .map(([instanceId, snap]) => ({ ...snap, id: instanceId }));
    if (removed.length === 0) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setExitingGhosts((prev) => [
        ...prev.filter((g) => !removed.some((r) => r.id === g.id)),
        ...removed,
      ]);
    });
    return () => {
      cancelled = true;
    };
  }, [columns]);

  useEffect(() => {
    const raf = requestAnimationFrame(recomputeVisibleColumns);
    return () => cancelAnimationFrame(raf);
  }, [canvasWidth, columnWidths, recomputeVisibleColumns]);

  useLayoutEffect(() => {
    if (!resizingColumn) return;
    const strip = stripScrollRef.current;
    const colNode = columnNodesRef.current.get(resizingColumn.columnId);
    if (!strip || !colNode) return;
    const stripRect = strip.getBoundingClientRect();
    const colRect = colNode.getBoundingClientRect();
    const colRightEdge =
      strip.scrollLeft + (colRect.right - stripRect.left) + STRIP_EDGE_PADDING_PX;
    const viewportRight = strip.scrollLeft + strip.clientWidth;
    if (colRightEdge > viewportRight) {
      strip.scrollLeft = colRightEdge - strip.clientWidth;
    }
  }, [columnWidths, resizingColumn]);

  const scrollColumnIntoView = useCallback(
    (columnId: ColumnId) => {
      const strip = stripScrollRef.current;
      const node = columnNodesRef.current.get(columnId);
      if (!strip || !node) return;
      const liveLayout = store.get(paneWorkspaceAtom).layout;
      if (liveLayout.mode !== 'tiled') return;

      const colIdx = liveLayout.columns.findIndex((c) => c.id === columnId);
      if (colIdx === -1) return;

      const stripRect = strip.getBoundingClientRect();
      const colRect = node.getBoundingClientRect();
      const colLeft = strip.scrollLeft + (colRect.left - stripRect.left);
      const colRight = colLeft + colRect.width;
      const viewLeft = strip.scrollLeft;
      const viewRight = viewLeft + strip.clientWidth;
      const maxScrollLeft = Math.max(0, strip.scrollWidth - strip.clientWidth);

      const hasPrev = colIdx > 0;
      const hasNext = colIdx < liveLayout.columns.length - 1;
      const maxSafeMargin = Math.max(
        STRIP_EDGE_PADDING_PX,
        strip.clientWidth - colRect.width - STRIP_EDGE_PADDING_PX,
      );
      const leftMargin = hasPrev
        ? Math.min(NEIGHBOR_PEEK_PX, maxSafeMargin)
        : STRIP_EDGE_PADDING_PX;
      const rightMargin = hasNext
        ? Math.min(NEIGHBOR_PEEK_PX, maxSafeMargin)
        : STRIP_EDGE_PADDING_PX;

      const needLeft = colLeft < viewLeft + leftMargin - 1;
      const needRight = colRight > viewRight - rightMargin + 1;

      let targetLeft: number | null = null;
      if (needLeft && !needRight) {
        targetLeft = Math.max(0, colLeft - leftMargin);
      } else if (needRight && !needLeft) {
        targetLeft = Math.min(maxScrollLeft, colRight + rightMargin - strip.clientWidth);
      } else if (needLeft && needRight) {
        if (colLeft < viewLeft) {
          targetLeft = Math.max(0, colLeft - STRIP_EDGE_PADDING_PX);
        } else if (colRight > viewRight) {
          targetLeft = Math.min(
            maxScrollLeft,
            colRight + STRIP_EDGE_PADDING_PX - strip.clientWidth,
          );
        }
      }

      if (targetLeft != null && Math.abs(targetLeft - strip.scrollLeft) > 1) {
        strip.scrollTo({ left: Math.round(targetLeft), behavior: 'smooth' });
      }
    },
    [store],
  );

  const focusedColumnId =
    effectiveFocus.kind === 'column' ? effectiveFocus.columnId : layout.focusedSlot.columnId;
  useEffect(() => {
    if (effectiveFocus.kind !== 'column' || activePointerGestureRef.current) {
      return;
    }
    const raf = requestAnimationFrame(() => {
      scrollColumnIntoView(focusedColumnId);
      tabNodesRef.current
        .get(focusedColumnId)
        ?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    });
    return () => cancelAnimationFrame(raf);
  }, [effectiveFocus.kind, focusedColumnId, scrollColumnIntoView]);

  const triggerCardFlash = useCallback((instanceId: string, settle: boolean) => {
    if (prefersReducedMotion()) return;
    setActiveFlash((prev) => ({ instanceId, seq: (prev?.seq ?? 0) + 1, settle }));
  }, []);

  const handleSettleEnd = useCallback((seq: number) => {
    setActiveFlash((prev) => (prev && prev.seq === seq ? { ...prev, settle: false } : prev));
  }, []);

  const handleFlashEnd = useCallback((seq: number) => {
    setActiveFlash((prev) => (prev && prev.seq === seq ? null : prev));
  }, []);

  const handleJumpToColumn = useCallback(
    (columnId: ColumnId) => {
      dispatch({ type: 'FOCUS_SLOT', slot: { kind: 'column', columnId, position: 'top' } });
      const liveLayout = store.get(paneWorkspaceAtom).layout;
      if (liveLayout.mode === 'tiled') {
        const col = liveLayout.columns.find((c) => c.id === columnId);
        if (col) {
          triggerCardFlash(getColumnTopNode(col).instanceId, false);
        }
      }
      requestAnimationFrame(() => {
        scrollColumnIntoView(columnId);
      });
    },
    [dispatch, scrollColumnIntoView, store, triggerCardFlash],
  );

  const handleExitTiled = useCallback(() => {
    dispatch({ type: 'EXIT_TILED', canvasSize: getCanvasSize() });
  }, [dispatch, getCanvasSize]);

  const handleCloseSlot = useCallback(
    (columnId: ColumnId, position: PaneColumnPosition, instanceId: string) => {
      dispatch({
        type: 'CLOSE_SLOT',
        slot: { kind: 'column', columnId, position },
        expectedInstanceId: instanceId,
      });
    },
    [dispatch],
  );

  const handleFloatPane = useCallback(
    (columnId: ColumnId, position: PaneColumnPosition) => {
      dispatch({
        type: 'FLOAT_FROM_SLOT',
        slot: { kind: 'column', columnId, position },
        canvasSize: getCanvasSize(),
      });
    },
    [dispatch, getCanvasSize],
  );

  const handleCollapsePaneToPill = useCallback(
    (columnId: ColumnId, position: PaneColumnPosition) => {
      dispatch({
        type: 'FLOAT_FROM_SLOT',
        slot: { kind: 'column', columnId, position },
        collapsed: true,
        canvasSize: getCanvasSize(),
      });
    },
    [dispatch, getCanvasSize],
  );

  const handleCloseOtherColumns = useCallback(
    (columnId: ColumnId) => {
      dispatch({ type: 'TILED_KEEP_ONLY_COLUMN', columnId });
    },
    [dispatch],
  );

  const handleSwapSlots = useCallback(
    (columnId: ColumnId) => {
      dispatch({ type: 'SWAP_VERTICAL_SLOTS', target: { kind: 'column', columnId } });
    },
    [dispatch],
  );

  const handleDetachBottom = useCallback(
    (columnId: ColumnId) => {
      dispatch({ type: 'DETACH_COLUMN_BOTTOM', columnId });
    },
    [dispatch],
  );

  const handleStartColumnResize = useCallback(
    (e: PointerEvent<HTMLDivElement>, colId: ColumnId, startW: number) => {
      e.preventDefault();
      e.stopPropagation();
      const col = columns.find((c) => c.id === colId);
      if (!col) return;
      const spec = getColumnSizeSpec(col);
      const upper = getTiledColumnMaxWidth(col, canvasWidth);
      const minBound = spec.minWidth;

      let prevClientX = e.clientX;
      let currentWidth = startW;
      let latestClientX = e.clientX;
      let rafId: number | null = null;
      let lastFrameTime = 0;

      const applyWidth = (rawNext: number) => {
        const clamped = Math.round(clamp(rawNext, minBound, upper));
        currentWidth = clamped;
        const atBound: 'min' | 'max' | null =
          rawNext <= minBound ? 'min' : rawNext >= upper ? 'max' : null;
        setResizingColumn({ columnId: colId, atBound });
        dispatch({ type: 'SET_COLUMN_WIDTH', columnId: colId, customWidthPx: clamped });
      };

      activePointerGestureRef.current = true;
      setResizingColumn({ columnId: colId, atBound: null });

      const autoGrowStep = (now: number) => {
        const strip = stripScrollRef.current;
        if (!strip) {
          rafId = null;
          return;
        }
        const stripRect = strip.getBoundingClientRect();
        const distFromRight = stripRect.right - latestClientX;
        if (distFromRight < AUTO_GROW_EDGE_ZONE && currentWidth < upper) {
          const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
          lastFrameTime = now;
          const intensity = clamp(
            (AUTO_GROW_EDGE_ZONE - distFromRight) / AUTO_GROW_EDGE_ZONE,
            0.15,
            1.4,
          );
          applyWidth(currentWidth + intensity * AUTO_GROW_MAX_PX_PER_SEC * dt);
          rafId = requestAnimationFrame(autoGrowStep);
        } else {
          rafId = null;
        }
      };

      const handleMove = (moveEvent: globalThis.PointerEvent) => {
        latestClientX = moveEvent.clientX;
        const deltaX = moveEvent.clientX - prevClientX;
        prevClientX = moveEvent.clientX;
        if (deltaX !== 0) {
          applyWidth(currentWidth + deltaX);
        }
        const strip = stripScrollRef.current;
        if (strip) {
          const stripRect = strip.getBoundingClientRect();
          if (stripRect.right - latestClientX < AUTO_GROW_EDGE_ZONE && currentWidth < upper) {
            if (rafId == null) {
              lastFrameTime = performance.now();
              rafId = requestAnimationFrame(autoGrowStep);
            }
          } else if (rafId != null) {
            cancelAnimationFrame(rafId);
            rafId = null;
          }
        }
      };

      startPointerSession({
        pointerId: e.pointerId,
        onMove: handleMove,
        onCleanup: () => {
          if (rafId != null) cancelAnimationFrame(rafId);
          activePointerGestureRef.current = false;
          setResizingColumn(null);
        },
      });
    },
    [canvasWidth, columns, dispatch, startPointerSession],
  );

  const handleResetColumnWidth = useCallback(
    (colId: ColumnId) => {
      dispatch({ type: 'SET_COLUMN_WIDTH', columnId: colId, customWidthPx: undefined });
    },
    [dispatch],
  );

  const measureColumnRects = useCallback(() => {
    const rects = new Map<ColumnId, DOMRect>();
    columnNodesRef.current.forEach((node, id) => {
      rects.set(id, node.getBoundingClientRect());
    });
    return rects;
  }, []);

  const handleStartReorderDrag = useCallback(
    (e: PointerEvent<HTMLButtonElement>, colId: ColumnId, position: PaneColumnPosition) => {
      const currentState = store.get(paneWorkspaceAtom);
      if (
        currentState.layout.mode !== 'tiled' ||
        countLayoutVisiblePanes(currentState.layout) <= 1
      ) {
        return;
      }
      const sourceCol = currentState.layout.columns.find((c) => c.id === colId);
      const draggedNode = sourceCol
        ? position === 'bottom'
          ? getColumnBottomNode(sourceCol)
          : getColumnTopNode(sourceCol)
        : null;
      let rects = measureColumnRects();
      if (!rects.has(colId)) return;
      e.preventDefault();
      e.stopPropagation();

      let latestX = e.clientX;
      let latestY = e.clientY;
      let latestDropTarget: TiledDropTarget = { kind: 'none' };
      let dragActivated = false;

      const computeCurrentDrop = (x: number, y: number, measuredRects: Map<ColumnId, DOMRect>) => {
        const liveLayout = store.get(paneWorkspaceAtom).layout;
        if (liveLayout.mode !== 'tiled') return { kind: 'none' } as const;
        return resolveDropTarget(
          x,
          y,
          liveLayout.columns,
          measuredRects,
          colId,
          position === 'bottom',
        );
      };

      let previewRects: Map<ColumnId, DOMRect> | null = null;
      const updatePreview = (x: number, y: number, measuredRects: Map<ColumnId, DOMRect>) => {
        latestX = x;
        latestY = y;
        const prevDropTarget = latestDropTarget;
        latestDropTarget = computeCurrentDrop(x, y, measuredRects);
        if (previewRects === measuredRects && isSameDropTarget(prevDropTarget, latestDropTarget)) {
          return;
        }
        previewRects = measuredRects;
        setDragPreview({
          columnId: colId,
          position,
          rects: measuredRects,
          dropTarget: latestDropTarget,
        });
      };

      const handleViewportShift = () => {
        if (!dragActivated) return;
        rects = measureColumnRects();
        updatePreview(latestX, latestY, rects);
      };

      activePointerGestureRef.current = true;
      dispatch({ type: 'FOCUS_SLOT', slot: { kind: 'column', columnId: colId, position } });

      window.addEventListener('scroll', handleViewportShift, true);
      window.addEventListener('resize', handleViewportShift);

      startPointerSession({
        pointerId: e.pointerId,
        origin: { x: e.clientX, y: e.clientY },
        onDragStart: (moveEvent) => {
          dragActivated = true;
          rects = measureColumnRects();
          updatePreview(moveEvent.clientX, moveEvent.clientY, rects);
        },
        onMove: (moveEvent) => {
          moveEvent.preventDefault();
          updatePreview(moveEvent.clientX, moveEvent.clientY, rects);
        },
        onEnd: (_endEvent, { dragged }) => {
          if (!dragged || latestDropTarget.kind === 'none') return;
          dispatch({
            type: 'REORDER_TILED',
            source: { columnId: colId, position },
            dropTarget: latestDropTarget,
          });
          if (draggedNode) {
            triggerCardFlash(draggedNode.instanceId, true);
          }
        },
        onCleanup: () => {
          activePointerGestureRef.current = false;
          window.removeEventListener('scroll', handleViewportShift, true);
          window.removeEventListener('resize', handleViewportShift);
          setDragPreview(null);
        },
      });
    },
    [dispatch, measureColumnRects, startPointerSession, store, triggerCardFlash],
  );

  const dropIndicator = useMemo(() => {
    if (!dragPreview || dragPreview.dropTarget.kind === 'none') return null;
    const { rects, dropTarget } = dragPreview;
    const colIds = columns.map((c) => c.id);

    if (dropTarget.kind === 'insert') {
      const fromIdx = colIds.indexOf(dragPreview.columnId);
      if (
        dragPreview.position === 'top' &&
        fromIdx !== -1 &&
        (dropTarget.index === fromIdx || dropTarget.index === fromIdx + 1)
      ) {
        return null;
      }
      const rectList = colIds.map((id) => rects.get(id)).filter((r): r is DOMRect => r != null);
      if (rectList.length === 0) return null;
      const top = Math.min(...rectList.map((r) => r.top));
      const bottom = Math.max(...rectList.map((r) => r.bottom));
      const left =
        dropTarget.index <= 0
          ? (rects.get(colIds[0]!)?.left ?? null)
          : dropTarget.index >= colIds.length
            ? (rects.get(colIds[colIds.length - 1]!)?.right ?? null)
            : (rects.get(colIds[dropTarget.index - 1]!)?.right ?? null);
      if (left == null) return null;
      return { kind: 'insert' as const, left, top, width: 6, height: bottom - top };
    }

    const rect = rects.get(dropTarget.targetColumnId);
    if (!rect) return null;
    return {
      kind: 'split-below' as const,
      left: rect.left,
      top: rect.top + rect.height / 2,
      width: rect.width,
      height: rect.height / 2,
    };
  }, [columns, dragPreview]);

  return (
    <div className="TiledPaneLayout bg-pane-canvas flex h-full w-full flex-col overflow-hidden">
      <header className="bg-pane-canvas px-tiled-gap pt-tiled-gap text-2xs flex shrink-0 items-center justify-between gap-1.5 pb-0">
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <SidebarToggleButton compact />
          <div className="scrollbar-hidden flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {columns.map((col) => (
              <TiledColumnTab
                key={col.id}
                registerNode={registerTabNode}
                column={col}
                isVisible={visibleColumnIds.has(col.id)}
                isFocused={effectiveFocus.kind === 'column' && effectiveFocus.columnId === col.id}
                onJump={handleJumpToColumn}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleExitTiled}
          className="bg-pane-bg text-text-secondary border-border-default hover:text-text-primary hover:border-border-strong inline-flex h-5 shrink-0 cursor-pointer items-center gap-1 rounded-sm border px-2 leading-normal transition-colors"
        >
          <Icon icon={PanelRight} className="h-3 w-3 shrink-0" />
          <span>
            <FormattedMessage defaultMessage="Exit Tiled View" />
          </span>
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div
          ref={stripScrollRef}
          onScroll={recomputeVisibleColumns}
          className="bg-pane-canvas scroll-px-tiled-gap py-tiled-gap pl-tiled-gap flex min-h-0 flex-1 overflow-x-auto overflow-y-hidden pr-0"
        >
          {columns.map((col, idx) => {
            const widthPx = columnWidths[idx]!;
            const topNode = getColumnTopNode(col);
            const bottomNode = getColumnBottomNode(col);
            const bottomRatio = col.body.kind === 'split' ? col.body.bottomRatio : 0;
            const isTopFocused =
              effectiveFocus.kind === 'column' &&
              effectiveFocus.columnId === col.id &&
              effectiveFocus.position === 'top';
            const isBottomFocused =
              effectiveFocus.kind === 'column' &&
              effectiveFocus.columnId === col.id &&
              effectiveFocus.position === 'bottom';
            const isResizing = resizingColumn?.columnId === col.id;
            const isAtBound = isResizing && resizingColumn.atBound != null;
            const isResizeHovered = !resizingColumn && hoveredResizeColId === col.id;
            const resizeState = isResizing
              ? isAtBound
                ? 'bound'
                : 'active'
              : isResizeHovered
                ? 'hover'
                : undefined;

            return (
              <div key={col.id} className="relative flex h-full shrink-0">
                <div
                  ref={(node) => registerColumnNode(col.id, node)}
                  style={{ width: widthPx }}
                  className="flex h-full shrink-0 flex-col"
                >
                  <VerticalSplitView
                    target={{ kind: 'column', columnId: col.id }}
                    bottomRatio={bottomRatio}
                    variant="tiled"
                    top={
                      <TiledCardSlot
                        registerNode={registerCardNode}
                        node={topNode}
                        columnId={col.id}
                        position="top"
                        focused={isTopFocused}
                        canDrag={visiblePaneCount > 1}
                        isDragging={
                          dragPreview?.columnId === col.id && dragPreview.position === 'top'
                        }
                        flash={activeFlash?.instanceId === topNode.instanceId ? activeFlash : null}
                        onSettleEnd={handleSettleEnd}
                        onFlashEnd={handleFlashEnd}
                        resizeState={resizeState}
                        onCloseSlot={handleCloseSlot}
                        onFloat={handleFloatPane}
                        onCollapseToPill={handleCollapsePaneToPill}
                        onCloseOtherColumns={
                          columns.length > 1 ? handleCloseOtherColumns : undefined
                        }
                        onDragHandlePointerDown={handleStartReorderDrag}
                      />
                    }
                    bottom={
                      bottomNode && (
                        <TiledCardSlot
                          registerNode={registerCardNode}
                          node={bottomNode}
                          columnId={col.id}
                          position="bottom"
                          focused={isBottomFocused}
                          canDrag={visiblePaneCount > 1}
                          isDragging={
                            dragPreview?.columnId === col.id && dragPreview.position === 'bottom'
                          }
                          flash={
                            activeFlash?.instanceId === bottomNode.instanceId ? activeFlash : null
                          }
                          onSettleEnd={handleSettleEnd}
                          onFlashEnd={handleFlashEnd}
                          resizeState={resizeState}
                          onCloseSlot={handleCloseSlot}
                          onFloat={handleFloatPane}
                          onCollapseToPill={handleCollapsePaneToPill}
                          onCloseOtherColumns={
                            columns.length > 1 ? handleCloseOtherColumns : undefined
                          }
                          onSwapSlots={handleSwapSlots}
                          onDetachBottom={handleDetachBottom}
                          onDragHandlePointerDown={handleStartReorderDrag}
                        />
                      )
                    }
                  />
                </div>

                <div
                  data-col-resize-handle
                  onPointerEnter={() => setHoveredResizeColId(col.id)}
                  onPointerLeave={() =>
                    setHoveredResizeColId((prev) => (prev === col.id ? null : prev))
                  }
                  onPointerDown={(e) => handleStartColumnResize(e, col.id, widthPx)}
                  onDoubleClick={() => handleResetColumnWidth(col.id)}
                  className="w-tiled-gap relative z-10 flex shrink-0 cursor-ew-resize items-center justify-start"
                >
                  <span aria-hidden className="absolute inset-y-0 right-0 -left-0.75" />
                  <span
                    aria-hidden
                    className={clsx(
                      'pointer-events-none absolute inset-y-1 left-0 w-0.5 rounded-full transition-colors duration-100',
                      isAtBound
                        ? 'bg-state-warning-text'
                        : isResizing
                          ? 'bg-brand-strong'
                          : isResizeHovered
                            ? 'bg-brand-strong/45'
                            : 'bg-transparent',
                    )}
                  />
                  <span
                    aria-hidden
                    className={clsx(
                      'pointer-events-none relative h-12 w-0.75 rounded-r-full transition-all duration-100',
                      isAtBound
                        ? 'bg-state-warning-text opacity-100'
                        : isResizing
                          ? 'bg-brand-strong h-16 opacity-100'
                          : isResizeHovered
                            ? 'bg-brand-strong opacity-90'
                            : 'opacity-0',
                    )}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {exitingGhosts.map((ghost) => (
          <div
            key={ghost.id}
            aria-hidden
            onAnimationEnd={() => setExitingGhosts((prev) => prev.filter((g) => g.id !== ghost.id))}
            style={{
              left: ghost.left,
              top: ghost.top,
              width: ghost.width,
              height: ghost.height,
            }}
            className="animate-tiled-card-out bg-pane-bg border-border-pane z-pane-focus-line pointer-events-none absolute flex flex-col overflow-hidden rounded-sm border shadow-sm"
          >
            <div className="min-h-pane-header flex items-center gap-1.5 px-2 text-sm">
              <PaneTitleLabel
                pane={ghost.pane}
                iconClassName="text-text-muted/60"
                titleClassName="text-text-subtle"
              />
            </div>
          </div>
        ))}
      </div>

      {dropIndicator &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={clsx(
              'z-overlay pointer-events-none fixed',
              dropIndicator.kind === 'insert'
                ? 'bg-brand-strong/75 -translate-x-1/2 rounded-full'
                : 'bg-brand-strong/20 border-brand-strong rounded border-2',
            )}
            style={{
              left: dropIndicator.left,
              top: dropIndicator.top,
              width: dropIndicator.width,
              height: dropIndicator.height,
            }}
          />,
          document.body,
        )}
    </div>
  );
};
