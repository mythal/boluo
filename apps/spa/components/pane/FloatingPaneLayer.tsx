import { useElementSize } from '@boluo/hooks/useElementSize';
import { useWindowPointerSession } from '@boluo/hooks/useWindowPointerSession';
import { throttleToFrame } from '@boluo/utils/frame';
import { clamp } from '@boluo/utils/number';
import clsx from 'clsx';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  type FC,
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import {
  clampFloatingPosition,
  getFloatingMaxHeight,
  getFloatingMaxWidth,
  MIN_FLOATING_HEIGHT,
  MIN_FLOATING_WIDTH,
} from '../../state/panes';
import {
  focusedSlotAtom,
  floatingPanesAtom,
  isTiledModeAtom,
  paneWorkspaceAtom,
} from '../../state/view.atoms';
import type { FloatId, FloatingPane } from '../../state/view.types';
import { PaneView } from './PaneRegistry';
import { CollapsedPanePill } from './CollapsedPanePill';
import { PaneFrameContext, type PaneFrameContextValue } from './PaneFrameContext';
import { PaneLayoutMenu } from './PaneLayoutMenu';
import { ResizePreviewOutline } from './ResizePreviewOutline';

const INITIAL_DESKTOP_PILL_SIZE = { width: 220, height: 36 } as const;

interface FloatingPaneFrameProps {
  pane: FloatingPane;
  canvasWidth: number;
  canvasHeight: number;
  focused: boolean;
  isTiled: boolean;
  pillZIndex: number;
  onRaisePill: (floatId: FloatId) => void;
}

const FloatingPaneFrame: FC<FloatingPaneFrameProps> = ({
  pane,
  canvasWidth,
  canvasHeight,
  focused,
  isTiled,
  pillZIndex,
  onRaisePill,
}) => {
  const intl = useIntl();
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const startPointerSession = useWindowPointerSession();
  const pillRef = useRef<HTMLDivElement | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const [resizePreview, setResizePreview] = useState<{
    axis: 'x' | 'y' | 'xy';
    width: number;
    height: number;
    atBound: boolean;
  } | null>(null);
  const activeResizeAxis = resizePreview?.axis ?? null;

  const isCollapsed = pane.presentation.kind === 'collapsed';
  const zIndex = pane.presentation.kind === 'expanded' ? pane.presentation.zIndex : pillZIndex;
  const pillSize = useElementSize(pillRef, {
    box: 'offset',
    enabled: isCollapsed,
    initialSize: INITIAL_DESKTOP_PILL_SIZE,
  });

  const maxFloatingWidth = getFloatingMaxWidth(canvasWidth);
  const maxFloatingHeight = getFloatingMaxHeight(canvasHeight);
  const renderedWidth = Math.min(pane.rect.width, maxFloatingWidth);
  const renderedHeight = Math.min(pane.rect.height, maxFloatingHeight);
  const boxW = isCollapsed ? pillSize.width : renderedWidth;
  const boxH = isCollapsed ? pillSize.height : renderedHeight;
  const { x: clampedX, y: clampedY } = clampFloatingPosition(
    pane.rect.x,
    pane.rect.y,
    boxW,
    boxH,
    canvasWidth,
    canvasHeight,
  );

  const handleFocus = useCallback(() => {
    if (isCollapsed) return;
    dispatch({ type: 'FOCUS_SLOT', slot: { kind: 'floating', floatId: pane.id } });
  }, [dispatch, isCollapsed, pane.id]);

  const handleExpand = useCallback(() => {
    dispatch({ type: 'SET_FLOAT_COLLAPSED', floatId: pane.id, collapsed: false });
  }, [dispatch, pane.id]);

  const handleCollapse = useCallback(() => {
    dispatch({ type: 'SET_FLOAT_COLLAPSED', floatId: pane.id, collapsed: true });
  }, [dispatch, pane.id]);

  const handleClose = useCallback(() => {
    dispatch({ type: 'CLOSE_SLOT', slot: { kind: 'floating', floatId: pane.id } });
  }, [dispatch, pane.id]);

  const handleDockToLayout = useCallback(() => {
    dispatch({ type: 'DOCK_FLOAT', floatId: pane.id });
  }, [dispatch, pane.id]);

  const handleDockToMain = useCallback(() => {
    dispatch({ type: 'DOCK_FLOAT_TO_MAIN', floatId: pane.id });
  }, [dispatch, pane.id]);

  const handleDragPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (!e.currentTarget.contains(e.target as Node)) return;
      if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (isCollapsed) {
        onRaisePill(pane.id);
      } else {
        handleFocus();
      }
      const origX = clampedX;
      const origY = clampedY;
      const scheduleDragOffset = throttleToFrame(setDragOffset);

      startPointerSession({
        pointerId: e.pointerId,
        origin: { x: e.clientX, y: e.clientY },
        onMove: (_moveEvent, { dx, dy }) => {
          const next = clampFloatingPosition(
            origX + dx,
            origY + dy,
            boxW,
            boxH,
            canvasWidth,
            canvasHeight,
          );
          scheduleDragOffset({ x: next.x - origX, y: next.y - origY });
        },
        onEnd: (_upEvent, { dx, dy, dragged }) => {
          if (!dragged) return;
          const clamped = clampFloatingPosition(
            origX + dx,
            origY + dy,
            boxW,
            boxH,
            canvasWidth,
            canvasHeight,
          );
          let finalX = clamped.x;
          let finalY = clamped.y;
          if (finalX < 28) finalX = 12;
          else if (canvasWidth - (finalX + boxW) < 28)
            finalX = Math.max(12, canvasWidth - boxW - 12);
          if (finalY < 28) finalY = 12;
          else if (canvasHeight - (finalY + boxH) < 28)
            finalY = Math.max(12, canvasHeight - boxH - 12);
          dispatch({ type: 'MOVE_FLOAT', floatId: pane.id, x: finalX, y: finalY });
        },
        onCleanup: () => {
          scheduleDragOffset.cancel();
          setDragOffset(null);
        },
      });
    },
    [
      boxH,
      boxW,
      canvasHeight,
      canvasWidth,
      clampedX,
      clampedY,
      dispatch,
      handleFocus,
      isCollapsed,
      onRaisePill,
      pane.id,
      startPointerSession,
    ],
  );

  const handleResizePointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>, axis: 'x' | 'y' | 'xy') => {
      e.preventDefault();
      e.stopPropagation();
      handleFocus();
      const origW = renderedWidth;
      const origH = renderedHeight;
      const resizesX = axis !== 'y';
      const resizesY = axis !== 'x';
      let currentW = origW;
      let currentH = origH;
      const schedulePreview = throttleToFrame((width: number, height: number, atBound: boolean) =>
        setResizePreview((prev) =>
          prev && (prev.width !== width || prev.height !== height || prev.atBound !== atBound)
            ? { ...prev, width, height, atBound }
            : prev,
        ),
      );
      setResizePreview({ axis, width: origW, height: origH, atBound: false });

      startPointerSession({
        pointerId: e.pointerId,
        origin: { x: e.clientX, y: e.clientY },
        dragThreshold: 0,
        onMove: (_moveEvent, { dx, dy }) => {
          const rawW = origW + dx;
          const rawH = origH + dy;
          if (resizesX) currentW = Math.round(clamp(rawW, MIN_FLOATING_WIDTH, maxFloatingWidth));
          if (resizesY) currentH = Math.round(clamp(rawH, MIN_FLOATING_HEIGHT, maxFloatingHeight));
          const atBound =
            (resizesX && (rawW <= MIN_FLOATING_WIDTH || rawW >= maxFloatingWidth)) ||
            (resizesY && (rawH <= MIN_FLOATING_HEIGHT || rawH >= maxFloatingHeight));
          schedulePreview(currentW, currentH, atBound);
        },
        onEnd: () => {
          if (currentW !== origW || currentH !== origH) {
            dispatch({
              type: 'RESIZE_FLOAT',
              floatId: pane.id,
              ...(resizesX ? { width: currentW } : {}),
              ...(resizesY ? { height: currentH } : {}),
              canvasSize: { width: canvasWidth, height: canvasHeight },
            });
          }
        },
        onCleanup: () => {
          schedulePreview.cancel();
          setResizePreview(null);
        },
      });
    },
    [
      canvasHeight,
      canvasWidth,
      dispatch,
      handleFocus,
      maxFloatingHeight,
      maxFloatingWidth,
      pane.id,
      renderedHeight,
      renderedWidth,
      startPointerSession,
    ],
  );

  const handleHeaderDoubleClick = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (!e.currentTarget.contains(e.target as Node)) return;
      if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
      handleCollapse();
    },
    [handleCollapse],
  );

  const frameContext = useMemo<PaneFrameContextValue>(
    () => ({
      onClose: handleClose,
      focusIndicator: 'top-line',
      onHeaderPointerDown: handleDragPointerDown,
      onHeaderDoubleClick: handleHeaderDoubleClick,
      headerTrailing: (
        <PaneLayoutMenu
          onCollapseToPill={handleCollapse}
          onDockToLayout={handleDockToLayout}
          dockLabel={isTiled ? <FormattedMessage defaultMessage="Move to Tiled View" /> : undefined}
          onMoveToMain={!isTiled ? handleDockToMain : undefined}
        />
      ),
    }),
    [
      handleClose,
      handleCollapse,
      handleDockToLayout,
      handleDockToMain,
      handleDragPointerDown,
      handleHeaderDoubleClick,
      isTiled,
    ],
  );

  const dragTransform = dragOffset
    ? `translate3d(${dragOffset.x}px, ${dragOffset.y}px, 0)`
    : undefined;

  if (isCollapsed) {
    return (
      <CollapsedPanePill
        ref={pillRef}
        pane={pane.node.data}
        expandLabel={intl.formatMessage({ defaultMessage: 'Expand Floating Window' })}
        onPointerDown={handleDragPointerDown}
        onExpand={handleExpand}
        onClose={handleClose}
        style={{ left: clampedX, top: clampedY, zIndex, transform: dragTransform }}
        className="pointer-events-auto absolute"
      />
    );
  }

  return (
    <div
      style={{
        left: clampedX,
        top: clampedY,
        width: renderedWidth,
        height: renderedHeight,
        zIndex,
        transform: dragTransform,
      }}
      className={clsx(
        'bg-pane-bg animate-pane-pop-in pane-padding-compact pointer-events-auto absolute isolate flex flex-col rounded border transition-[border-color,box-shadow] duration-150',
        focused ? 'border-border-focus shadow-2xl' : 'border-border-strong shadow-md',
      )}
    >
      <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-[inherit]">
        <PaneFrameContext value={frameContext}>
          <PaneView
            key={pane.node.instanceId}
            node={pane.node}
            slot={{ kind: 'floating', floatId: pane.id }}
          />
        </PaneFrameContext>
      </div>

      {resizePreview && (
        <ResizePreviewOutline
          atBound={resizePreview.atBound}
          style={{ width: resizePreview.width, height: resizePreview.height }}
          className="absolute top-0 left-0 rounded"
        />
      )}

      <div
        onPointerDown={(e) => handleResizePointerDown(e, 'x')}
        className="group z-pane-focus-line absolute top-2 -right-1.5 bottom-3 flex w-2.5 cursor-ew-resize touch-none items-center justify-center"
      >
        <span
          aria-hidden
          className={clsx(
            'pointer-events-none w-0.75 rounded-full transition-all duration-100',
            activeResizeAxis === 'x'
              ? 'bg-brand-strong h-16 opacity-100'
              : 'bg-brand-strong/80 h-12 opacity-0 group-hover:opacity-100',
          )}
        />
      </div>

      <div
        onPointerDown={(e) => handleResizePointerDown(e, 'y')}
        className="group z-pane-focus-line absolute right-3 -bottom-1.5 left-2 flex h-2.5 cursor-ns-resize touch-none items-center justify-center"
      >
        <span
          aria-hidden
          className={clsx(
            'pointer-events-none h-0.75 rounded-full transition-all duration-100',
            activeResizeAxis === 'y'
              ? 'bg-brand-strong w-16 opacity-100'
              : 'bg-brand-strong/80 w-12 opacity-0 group-hover:opacity-100',
          )}
        />
      </div>

      <div
        data-float-resize-handle
        onPointerDown={(e) => handleResizePointerDown(e, 'xy')}
        className={clsx(
          'z-pane-focus-line absolute -right-1 -bottom-1 flex h-4 w-4 cursor-nwse-resize touch-none items-center justify-center rounded-br transition-colors',
          activeResizeAxis === 'xy' ? 'bg-brand-strong/25' : 'hover:bg-brand-strong/20',
        )}
      >
        <span
          aria-hidden
          className={clsx(
            'h-2 w-2 rounded-br-xs border-r-2 border-b-2 transition-colors',
            activeResizeAxis === 'xy' ? 'border-brand-strong' : 'border-text-subtle',
          )}
        />
      </div>
    </div>
  );
};

interface FloatingPaneLayerProps {
  canvasWidth: number;
  canvasHeight: number;
}

export const FloatingPaneLayer: FC<FloatingPaneLayerProps> = ({ canvasWidth, canvasHeight }) => {
  const floats = useAtomValue(floatingPanesAtom);
  const focusedSlot = useAtomValue(focusedSlotAtom);
  const isTiled = useAtomValue(isTiledModeAtom);
  const [pillOrder, setPillOrder] = useState<FloatId[]>([]);

  const handleRaisePill = useCallback((floatId: FloatId) => {
    setPillOrder((prev) =>
      prev[prev.length - 1] === floatId ? prev : [...prev.filter((id) => id !== floatId), floatId],
    );
  }, []);

  if (floats.length === 0) return null;

  const basePillZIndex =
    floats.reduce(
      (max, fp) =>
        fp.presentation.kind === 'expanded' ? Math.max(max, fp.presentation.zIndex) : max,
      1,
    ) + 1;

  return (
    <div className="FloatingPaneLayer z-floating pointer-events-none absolute inset-0 isolate overflow-hidden">
      {floats.map((fp) => (
        <FloatingPaneFrame
          key={fp.id}
          pane={fp}
          canvasWidth={canvasWidth}
          canvasHeight={canvasHeight}
          focused={focusedSlot.kind === 'floating' && focusedSlot.floatId === fp.id}
          isTiled={isTiled}
          pillZIndex={basePillZIndex + pillOrder.indexOf(fp.id) + 1}
          onRaisePill={handleRaisePill}
        />
      ))}
    </div>
  );
};
