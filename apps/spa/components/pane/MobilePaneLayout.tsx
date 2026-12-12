import { useElementSize } from '@boluo/hooks/useElementSize';
import { useWindowPointerSession } from '@boluo/hooks/useWindowPointerSession';
import PanelBottomOpen from '@boluo/icons/PanelBottomOpen';
import Pill from '@boluo/icons/Pill';
import SplitVertical from '@boluo/icons/SplitVertical';
import { toggle } from '@boluo/utils/function';
import { clamp } from '@boluo/utils/number';
import clsx from 'clsx';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  type FC,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useGetPaneCanvasSize, usePaneSplitActions } from '../../hooks/useOpenPane';
import {
  getMobileActiveSplit,
  getSplitBottom,
  getSplitTop,
  getTopExpandedFloat,
  isSamePane,
  resolveMobileActiveTiledColumn,
} from '../../state/panes';
import { floatingPanesAtom, paneWorkspaceAtom } from '../../state/view.atoms';
import { PaneProvider } from '../../state/view.context';
import type {
  DockedLayout,
  DockedSlot,
  FloatingPane,
  MobilePillSnap,
  PaneNode,
  PaneSlot,
  SubPaneHistory,
  VerticalSplitTarget,
} from '../../state/view.types';
import { PaneEmpty } from '../PaneEmpty';
import { PaneView } from '../PaneSwitch';
import { SidebarToggleButton } from '../sidebar/SidebarToggleButton';
import { CollapsedPanePill } from './CollapsedPanePill';
import { PaneFrameContext, type PaneFrameContextValue } from './PaneFrameContext';
import { PaneHeaderIconButton } from './PaneHeaderIconButton';
import { PaneLayoutMenu } from './PaneLayoutMenu';
import { SubPaneHistoryNav } from './SubPaneHistoryNav';
import { VerticalSplitView } from './VerticalSplitView';

const EDGE_MARGIN = 8;
const SAFE_TOP = 48;
const SAFE_BOTTOM_CLEARANCE = 88;
const HALF_SHEET_RATIO = 0.6;
const TALL_SHEET_RATIO = 0.88;
const INITIAL_MOBILE_PILL_SIZE = { width: 196, height: 36 } as const;

interface MobileFloatingPillProps {
  pane: FloatingPane;
  stackIndex: number;
  canvasWidth: number;
  canvasHeight: number;
  onExpand: () => void;
  onSnap: (snap: MobilePillSnap) => void;
  onClose: () => void;
}

const MobileFloatingPill: FC<MobileFloatingPillProps> = ({
  pane,
  stackIndex,
  canvasWidth,
  canvasHeight,
  onExpand,
  onSnap,
  onClose,
}) => {
  const intl = useIntl();
  const pillRef = useRef<HTMLDivElement | null>(null);
  const pillSize = useElementSize(pillRef, {
    box: 'offset',
    initialSize: INITIAL_MOBILE_PILL_SIZE,
  });
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const startPointerSession = useWindowPointerSession();

  const defaultY = Math.max(SAFE_TOP, canvasHeight - SAFE_BOTTOM_CLEARANCE - 44 - stackIndex * 44);
  const persistedSnap = pane.mobileSnap;
  const side = persistedSnap?.side ?? 'right';
  const rawY = persistedSnap?.y ?? defaultY;

  const maxX = Math.max(EDGE_MARGIN, canvasWidth - pillSize.width - EDGE_MARGIN);
  const maxY = Math.max(SAFE_TOP, canvasHeight - SAFE_BOTTOM_CLEARANCE - pillSize.height);
  const clampX = (x: number) => clamp(x, EDGE_MARGIN, maxX);
  const clampY = (y: number) => clamp(y, SAFE_TOP, maxY);

  const restX = side === 'left' ? EDGE_MARGIN : maxX;
  const restY = clampY(rawY);

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const originX = restX;
    const originY = restY;

    startPointerSession({
      pointerId: e.pointerId,
      origin: { x: e.clientX, y: e.clientY },
      onMove: (_moveEvent, { dx, dy }) => {
        setDragPos({
          x: Math.round(clampX(originX + dx)),
          y: Math.round(clampY(originY + dy)),
        });
      },
      onEnd: (_endEvent, { dx, dy, dragged }) => {
        if (!dragged) return;
        const finalX = clampX(originX + dx);
        const finalY = clampY(originY + dy);
        const center = finalX + pillSize.width / 2;
        const nextSide: 'left' | 'right' = center < canvasWidth / 2 ? 'left' : 'right';
        onSnap({ side: nextSide, y: Math.round(finalY) });
        setDragPos(null);
      },
      onCleanup: () => {
        setDragPos(null);
      },
    });
  };

  const left = dragPos ? dragPos.x : restX;
  const top = dragPos ? dragPos.y : restY;

  return (
    <CollapsedPanePill
      ref={pillRef}
      pane={pane.node.data}
      expandLabel={intl.formatMessage({ defaultMessage: 'Open Bottom Sheet' })}
      style={{ left, top }}
      onPointerDown={handlePointerDown}
      onExpand={onExpand}
      onClose={onClose}
      className={clsx(
        'z-sub-overlay absolute max-w-[calc(100%-16px)]',
        dragPos == null && 'transition-[left,top] duration-150 ease-out',
      )}
    />
  );
};

interface BottomSheetFrameProps {
  node: PaneNode;
  slot: PaneSlot;
  canvasHeight: number;
  subHistory?: SubPaneHistory | null;
  onStepSub?: (delta: -1 | 1) => void;
  onSplitBelow: () => void;
  onCollapseToPill: () => void;
  onClose: () => void;
}

const BottomSheetFrame: FC<BottomSheetFrameProps> = ({
  node,
  slot,
  canvasHeight,
  subHistory,
  onStepSub,
  onSplitBelow,
  onCollapseToPill,
  onClose,
}) => {
  const intl = useIntl();
  const [tall, setTall] = useState(false);
  const [dragHeightPx, setDragHeightPx] = useState<number | null>(null);
  const startPointerSession = useWindowPointerSession();

  const targetRatio = tall ? TALL_SHEET_RATIO : HALF_SHEET_RATIO;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      if (event.target instanceof Element && event.target.closest('[role="menu"]')) return;
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleBarPointerDown = useCallback(
    (e: PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      const startHeight = canvasHeight * targetRatio;

      startPointerSession({
        pointerId: e.pointerId,
        origin: { x: e.clientX, y: e.clientY },
        onMove: (_moveEvent, { dy }) => {
          setDragHeightPx(Math.round(clamp(startHeight - dy, 120, canvasHeight * 0.92)));
        },
        onTap: () => {
          setTall(toggle);
        },
        onEnd: (_endEvent, { dy, dragged }) => {
          setDragHeightPx(null);
          if (!dragged) return;
          const finalHeight = startHeight - dy;
          if (finalHeight < Math.min(240, canvasHeight * 0.36) || (!tall && dy > 130)) {
            onClose();
            return;
          }
          setTall(finalHeight >= canvasHeight * 0.73);
        },
        onCleanup: () => {
          setDragHeightPx(null);
        },
      });
    },
    [canvasHeight, onClose, startPointerSession, tall, targetRatio],
  );

  const canSubBack = (subHistory?.back.length ?? 0) > 0;
  const canSubForward = (subHistory?.forward.length ?? 0) > 0;
  const hasSubHistory = canSubBack || canSubForward;

  const frameContext = useMemo<PaneFrameContextValue>(
    () => ({
      onClose,
      showTopFocusLine: false,
      headerAlwaysActive: true,
      headerTrailing: (
        <>
          {onStepSub && hasSubHistory && (
            <SubPaneHistoryNav
              canBack={canSubBack}
              canForward={canSubForward}
              onBack={() => onStepSub(-1)}
              onForward={() => onStepSub(1)}
            />
          )}
          <PaneHeaderIconButton
            icon={SplitVertical}
            label={intl.formatMessage({ defaultMessage: 'Split Vertically' })}
            onClick={onSplitBelow}
          />
          <PaneHeaderIconButton
            icon={Pill}
            label={intl.formatMessage({ defaultMessage: 'Collapse to pill' })}
            onClick={onCollapseToPill}
          />
        </>
      ),
    }),
    [
      canSubBack,
      canSubForward,
      hasSubHistory,
      intl,
      onClose,
      onCollapseToPill,
      onSplitBelow,
      onStepSub,
    ],
  );

  return (
    <div
      role="dialog"
      aria-label={intl.formatMessage({ defaultMessage: 'Bottom Sheet' })}
      className="BottomSheetFrame z-sheet absolute inset-0 flex flex-col justify-end"
    >
      <div
        aria-hidden
        onClick={onClose}
        className="bg-surface-backdrop absolute inset-0 backdrop-blur-[1px]"
      />
      <div
        style={dragHeightPx != null ? { height: dragHeightPx } : undefined}
        className={clsx(
          'bg-pane-bg border-border-strong animate-pane-pop-in pane-padding-compact relative flex max-h-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-t-xl border-t pb-[env(safe-area-inset-bottom)] shadow-xl',
          dragHeightPx == null && 'transition-[height] duration-200',
          dragHeightPx == null && (tall ? 'h-[88%]' : 'h-[60%]'),
        )}
      >
        <button
          type="button"
          onPointerDown={handleBarPointerDown}
          className="flex w-full shrink-0 cursor-row-resize touch-none justify-center pt-2 pb-1"
          aria-label={intl.formatMessage({ defaultMessage: 'Resize Bottom Sheet' })}
        >
          <span className="bg-border-strong h-1 w-10 rounded-full" />
        </button>
        <div className="min-h-0 flex-1 overflow-hidden">
          <PaneFrameContext value={frameContext}>
            <PaneView key={node.instanceId} node={node} slot={slot} />
          </PaneFrameContext>
        </div>
      </div>
    </div>
  );
};

interface Props {
  layout: DockedLayout;
  defaultPane?: ReactNode;
  canvasWidth: number;
  canvasHeight: number;
}

export const MobilePaneLayout: FC<Props> = ({ layout, defaultPane, canvasWidth, canvasHeight }) => {
  const floats = useAtomValue(floatingPanesAtom);
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const getCanvasSize = useGetPaneCanvasSize();

  const activeTiledCol = layout.mode === 'tiled' ? resolveMobileActiveTiledColumn(layout) : null;
  const activeSplit = getMobileActiveSplit(layout);

  const topNode = getSplitTop(activeSplit);
  const bottomNode = getSplitBottom(activeSplit);
  const bottomRatio = activeSplit?.kind === 'split' ? activeSplit.bottomRatio : 0;

  // Depend on the column id: the column object is replaced on every split-ratio drag frame.
  const activeColumnId = activeTiledCol?.id;

  const topSlot = useMemo<DockedSlot>(
    () =>
      activeColumnId == null
        ? { kind: 'main' }
        : { kind: 'column', columnId: activeColumnId, position: 'top' },
    [activeColumnId],
  );

  const bottomSlot = useMemo<DockedSlot>(
    () =>
      activeColumnId == null
        ? { kind: 'main-bottom' }
        : { kind: 'column', columnId: activeColumnId, position: 'bottom' },
    [activeColumnId],
  );

  const splitTarget: VerticalSplitTarget = useMemo(
    () =>
      activeColumnId == null ? { kind: 'main' } : { kind: 'column', columnId: activeColumnId },
    [activeColumnId],
  );

  const subHistory = layout.mode === 'main-sub' ? layout.sub : null;

  const activeExpandedFloat = useMemo(() => getTopExpandedFloat(floats), [floats]);

  const collapsedFloats = useMemo(
    () => floats.filter((f) => f.presentation.kind === 'collapsed'),
    [floats],
  );

  const handleSwapTopBottom = useCallback(() => {
    dispatch({ type: 'SWAP_VERTICAL_SLOTS', target: splitTarget });
  }, [dispatch, splitTarget]);

  const handleFloatBottom = useCallback(() => {
    dispatch({
      type: 'FLOAT_FROM_SLOT',
      slot: bottomSlot,
      collapsed: false,
      canvasSize: getCanvasSize(),
    });
  }, [bottomSlot, dispatch, getCanvasSize]);

  const handleCloseBottomSlot = useCallback(() => {
    dispatch({ type: 'CLOSE_SLOT', slot: bottomSlot });
  }, [bottomSlot, dispatch]);

  const handleCloseSubSheet = useCallback(() => {
    dispatch({ type: 'CLOSE_SUB' });
  }, [dispatch]);

  // Stable sheet callbacks keep BottomSheetFrame's key listener and frame context
  // from being rebuilt on every layout render (e.g. while resizing the split).
  const activeFloatId = activeExpandedFloat?.id ?? null;

  const handleFloatSheetSplitBelow = useCallback(() => {
    if (activeFloatId == null) return;
    dispatch({ type: 'DOCK_TO_SPLIT_BELOW', source: { kind: 'floating', floatId: activeFloatId } });
  }, [activeFloatId, dispatch]);

  const handleFloatSheetCollapse = useCallback(() => {
    if (activeFloatId == null) return;
    dispatch({
      type: 'SET_FLOAT_COLLAPSED',
      floatId: activeFloatId,
      collapsed: true,
      isMobile: true,
    });
  }, [activeFloatId, dispatch]);

  const handleFloatSheetClose = useCallback(() => {
    if (activeFloatId == null) return;
    dispatch({ type: 'CLOSE_SLOT', slot: { kind: 'floating', floatId: activeFloatId } });
  }, [activeFloatId, dispatch]);

  const handleSubSheetSplitBelow = useCallback(() => {
    dispatch({ type: 'DOCK_TO_SPLIT_BELOW', source: { kind: 'sub' } });
  }, [dispatch]);

  const handleSubSheetCollapse = useCallback(() => {
    dispatch({
      type: 'FLOAT_FROM_SLOT',
      slot: { kind: 'sub' },
      collapsed: true,
      canvasSize: getCanvasSize(),
    });
  }, [dispatch, getCanvasSize]);

  const handleStepSub = useCallback(
    (delta: -1 | 1) => {
      dispatch({ type: 'SUB_STEP', delta, isMobile: true });
    },
    [dispatch],
  );

  const topData = topNode?.data ?? null;
  const hasActiveTopVerticalSplit =
    topData != null && bottomNode != null && isSamePane(bottomNode.data, topData);

  const { onSplitVertically: handleToggleTopVerticalSplit } = usePaneSplitActions(
    topData,
    topSlot,
    { toggle: true },
  );

  const hasTopNode = topNode != null;
  const handleCollapseTopToPill = useCallback(() => {
    dispatch({
      type: 'FLOAT_FROM_SLOT',
      slot: topSlot,
      collapsed: true,
      canvasSize: getCanvasSize(),
    });
  }, [dispatch, getCanvasSize, topSlot]);

  const topFrameContext = useMemo<PaneFrameContextValue>(
    () => ({
      showTopFocusLine: true,
      headerLeading: <SidebarToggleButton />,
      headerTrailing: hasTopNode ? (
        <PaneLayoutMenu
          onCollapseToPill={handleCollapseTopToPill}
          onSplitVertically={handleToggleTopVerticalSplit}
          verticalSplitActive={hasActiveTopVerticalSplit}
        />
      ) : undefined,
    }),
    [handleCollapseTopToPill, handleToggleTopVerticalSplit, hasActiveTopVerticalSplit, hasTopNode],
  );

  const bottomFrameContext = useMemo<PaneFrameContextValue>(
    () => ({
      onClose: handleCloseBottomSlot,
      showTopFocusLine: true,
      headerTrailing: (
        <PaneLayoutMenu
          onSwapVertical={handleSwapTopBottom}
          onFloat={handleFloatBottom}
          floatIcon={PanelBottomOpen}
          floatLabel={<FormattedMessage defaultMessage="Open in Bottom Sheet" />}
        />
      ),
    }),
    [handleCloseBottomSlot, handleFloatBottom, handleSwapTopBottom],
  );

  return (
    <div className="MobilePaneLayout bg-pane-bg pane-padding-compact relative flex h-full w-full flex-col overflow-hidden">
      <VerticalSplitView
        target={splitTarget}
        bottomRatio={bottomRatio}
        variant="mobile"
        top={
          <PaneFrameContext value={topFrameContext}>
            {topNode ? (
              <PaneView key={topNode.instanceId} node={topNode} slot={topSlot} />
            ) : (
              <PaneProvider instanceId="default-main" slot={{ kind: 'main' }}>
                {defaultPane ?? <PaneEmpty />}
              </PaneProvider>
            )}
          </PaneFrameContext>
        }
        bottom={
          bottomNode && (
            <PaneFrameContext value={bottomFrameContext}>
              <PaneView key={bottomNode.instanceId} node={bottomNode} slot={bottomSlot} />
            </PaneFrameContext>
          )
        }
      />

      {collapsedFloats.map((fp, idx) => (
        <MobileFloatingPill
          key={fp.id}
          pane={fp}
          stackIndex={idx}
          canvasWidth={canvasWidth}
          canvasHeight={canvasHeight}
          onExpand={() =>
            dispatch({
              type: 'SET_FLOAT_COLLAPSED',
              floatId: fp.id,
              collapsed: false,
              isMobile: true,
            })
          }
          onSnap={(snap) => dispatch({ type: 'SNAP_MOBILE_PILL', floatId: fp.id, snap })}
          onClose={() =>
            dispatch({ type: 'CLOSE_SLOT', slot: { kind: 'floating', floatId: fp.id } })
          }
        />
      ))}

      {activeExpandedFloat && (
        <BottomSheetFrame
          node={activeExpandedFloat.node}
          slot={{ kind: 'floating', floatId: activeExpandedFloat.id }}
          canvasHeight={canvasHeight}
          onSplitBelow={handleFloatSheetSplitBelow}
          onCollapseToPill={handleFloatSheetCollapse}
          onClose={handleFloatSheetClose}
        />
      )}

      {!activeExpandedFloat && subHistory && (
        <BottomSheetFrame
          node={subHistory.current}
          slot={{ kind: 'sub' }}
          canvasHeight={canvasHeight}
          subHistory={subHistory}
          onStepSub={handleStepSub}
          onSplitBelow={handleSubSheetSplitBelow}
          onCollapseToPill={handleSubSheetCollapse}
          onClose={handleCloseSubSheet}
        />
      )}
    </div>
  );
};
