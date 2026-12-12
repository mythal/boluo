import { useWindowPointerSession } from '@boluo/hooks/useWindowPointerSession';
import { clamp } from '@boluo/utils/number';
import clsx from 'clsx';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import {
  type FC,
  type PointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useGetPaneCanvasSize, usePaneSplitActions } from '../../hooks/useOpenPane';
import {
  DEFAULT_SUB_PANE_WIDTH,
  getSplitBottom,
  getSplitTop,
  getSubPaneMaxWidth,
  INLINE_SUB_PANE_MIN_WIDTH,
  MIN_SUB_PANE_WIDTH,
  subHistoryActiveIndex,
  subHistoryToItems,
} from '../../state/panes';
import { getPaneIdentityKey } from '../../state/pane-specs';
import {
  effectiveFocusSlotAtom,
  paneWorkspaceAtom,
  subPaneWidthAtom,
} from '../../state/view.atoms';
import { PaneProvider } from '../../state/view.context';
import type {
  MainSubLayout,
  PaneData,
  PaneSlot,
  SubPaneHistory,
  VerticalSplitTarget,
} from '../../state/view.types';
import { PaneEmpty } from '../PaneEmpty';
import { PaneView } from '../PaneSwitch';
import { SidebarToggleButton } from '../sidebar/SidebarToggleButton';
import { PaneFrameContext, type PaneFrameContextValue } from './PaneFrameContext';
import { PaneLayoutMenu, PaneMenuItemButton } from './PaneLayoutMenu';
import { PaneTitleLabel } from './PaneTitleMeta';
import { SubPaneHistoryNav } from './SubPaneHistoryNav';
import { VerticalSplitView } from './VerticalSplitView';

const MAIN_SPLIT_TARGET: VerticalSplitTarget = { kind: 'main' };
const MAIN_SLOT: PaneSlot = { kind: 'main' };
const MAIN_BOTTOM_SLOT: PaneSlot = { kind: 'main-bottom' };
const SUB_SLOT: PaneSlot = { kind: 'sub' };

interface SubPaneHistoryItemProps {
  pane: PaneData;
  isCurrent: boolean;
  onSelect: () => void;
}

const SubPaneHistoryItem: FC<SubPaneHistoryItemProps> = ({ pane, isCurrent, onSelect }) => (
  <PaneMenuItemButton
    onSelect={onSelect}
    className={clsx(
      'flex w-full cursor-pointer items-center gap-2 rounded-xs px-2 py-1 text-left',
      isCurrent ? 'bg-surface-selectable-selected' : 'hover:bg-surface-interactive-hover',
    )}
  >
    <PaneTitleLabel
      pane={pane}
      titleClassName={clsx(
        'text-xs',
        isCurrent ? 'text-text-primary font-semibold' : 'text-text-secondary',
      )}
    />
  </PaneMenuItemButton>
);

interface SubPaneHeaderControlsProps {
  sub: SubPaneHistory;
  hasMain: boolean;
  onBack: () => void;
  onForward: () => void;
  onJump: (index: number) => void;
  onClearHistory: () => void;
  onFloatCurrent: () => void;
  onCollapseCurrentToPill: () => void;
  onEnterTiled: () => void;
  onMoveToMain: () => void;
  onSwapWithMain: () => void;
  onSplitHorizontally?: () => void;
  onSplitVertically?: () => void;
}

const SubPaneHeaderControls: FC<SubPaneHeaderControlsProps> = ({
  sub,
  hasMain,
  onBack,
  onForward,
  onJump,
  onClearHistory,
  onFloatCurrent,
  onCollapseCurrentToPill,
  onEnterTiled,
  onMoveToMain,
  onSwapWithMain,
  onSplitHorizontally,
  onSplitVertically,
}) => {
  const intl = useIntl();
  const items = useMemo(() => subHistoryToItems(sub), [sub]);
  const activeIdx = subHistoryActiveIndex(sub);
  const canBack = sub.back.length > 0;
  const canForward = sub.forward.length > 0;
  const hasHistory = canBack || canForward;

  return (
    <>
      <SubPaneHistoryNav
        canBack={canBack}
        canForward={canForward}
        onBack={onBack}
        onForward={onForward}
      />
      <PaneLayoutMenu
        label={intl.formatMessage({ defaultMessage: 'Secondary Pane Menu' })}
        showText={false}
        onFloat={onFloatCurrent}
        onCollapseToPill={onCollapseCurrentToPill}
        onEnterTiled={onEnterTiled}
        onMoveToMain={onMoveToMain}
        onSwapMainSub={hasMain ? onSwapWithMain : undefined}
        swapLabel={<FormattedMessage defaultMessage="Swap with Main Pane" />}
        onSplitHorizontally={onSplitHorizontally}
        onSplitVertically={onSplitVertically}
        renderExtra={
          hasHistory
            ? (select) => (
                <>
                  <div className="border-border-subtle border-t p-1">
                    <div className="text-text-subtle text-2xs px-2 py-1 font-medium">
                      <FormattedMessage defaultMessage="History" />
                    </div>
                    <div className="max-h-52 space-y-0.5 overflow-y-auto">
                      {items.map((pane, idx) => (
                        <SubPaneHistoryItem
                          key={getPaneIdentityKey(pane)}
                          pane={pane}
                          isCurrent={idx === activeIdx}
                          onSelect={() => select(() => onJump(idx))}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="border-border-subtle border-t p-1">
                    <PaneMenuItemButton
                      onSelect={() => select(onClearHistory)}
                      className="text-text-muted hover:text-text-primary hover:bg-surface-interactive-hover focus:text-text-primary w-full cursor-pointer rounded-xs px-2 py-1 text-left text-xs"
                    >
                      <FormattedMessage defaultMessage="Clear History" />
                    </PaneMenuItemButton>
                  </div>
                </>
              )
            : undefined
        }
      />
    </>
  );
};

interface Props {
  layout: MainSubLayout;
  defaultPane?: ReactNode;
  canvasWidth: number;
}

export const MainSubPaneLayout: FC<Props> = ({ layout, defaultPane, canvasWidth }) => {
  const effectiveFocus = useAtomValue(effectiveFocusSlotAtom);
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const getCanvasSize = useGetPaneCanvasSize();
  const [storedSubWidth, setStoredSubWidth] = useAtom(subPaneWidthAtom);
  // Held locally while dragging so localStorage is written once per gesture.
  const [draggingSubWidth, setDraggingSubWidth] = useState<number | null>(null);
  const subWidth = draggingSubWidth ?? storedSubWidth;
  const startPointerSession = useWindowPointerSession();

  const mainNode = getSplitTop(layout.main);
  const mainBottomNode = getSplitBottom(layout.main);
  const mainBottomRatio = layout.main?.kind === 'split' ? layout.main.bottomRatio : 0;
  const subHistory = layout.sub;
  const activeSubNode = subHistory?.current ?? null;
  const isOverlaySub = canvasWidth < INLINE_SUB_PANE_MIN_WIDTH;

  const handleSubBack = useCallback(() => {
    dispatch({ type: 'SUB_STEP', delta: -1 });
  }, [dispatch]);

  const handleSubForward = useCallback(() => {
    dispatch({ type: 'SUB_STEP', delta: 1 });
  }, [dispatch]);

  const handleJumpSub = useCallback(
    (index: number) => {
      dispatch({ type: 'SUB_JUMP', index });
    },
    [dispatch],
  );

  const handleClearSubHistory = useCallback(() => {
    dispatch({ type: 'SUB_CLEAR_HISTORY' });
  }, [dispatch]);

  const handleCloseSub = useCallback(() => {
    dispatch({ type: 'CLOSE_SUB' });
  }, [dispatch]);

  const handleMoveMainToSub = useCallback(() => {
    dispatch({ type: 'MOVE_MAIN_TO_SUB' });
  }, [dispatch]);

  const handleMoveSubToMain = useCallback(() => {
    dispatch({ type: 'MOVE_SUB_TO_MAIN' });
  }, [dispatch]);

  const handleSwapWithMain = useCallback(() => {
    dispatch({ type: 'SWAP_MAIN_AND_SUB' });
  }, [dispatch]);

  const handleFloatMain = useCallback(() => {
    dispatch({
      type: 'FLOAT_FROM_SLOT',
      slot: MAIN_SLOT,
      canvasSize: getCanvasSize(),
    });
  }, [dispatch, getCanvasSize]);

  const handleCollapseMainToPill = useCallback(() => {
    dispatch({
      type: 'FLOAT_FROM_SLOT',
      slot: MAIN_SLOT,
      collapsed: true,
      canvasSize: getCanvasSize(),
    });
  }, [dispatch, getCanvasSize]);

  const handleFloatCurrentSub = useCallback(() => {
    dispatch({
      type: 'FLOAT_FROM_SLOT',
      slot: SUB_SLOT,
      canvasSize: getCanvasSize(),
    });
  }, [dispatch, getCanvasSize]);

  const handleCollapseCurrentSubToPill = useCallback(() => {
    dispatch({
      type: 'FLOAT_FROM_SLOT',
      slot: SUB_SLOT,
      collapsed: true,
      canvasSize: getCanvasSize(),
    });
  }, [dispatch, getCanvasSize]);

  const handleEnterTiled = useCallback(() => {
    dispatch({ type: 'ENTER_TILED' });
  }, [dispatch]);

  const handleSwapMainVertical = useCallback(() => {
    dispatch({ type: 'SWAP_VERTICAL_SLOTS', target: { kind: 'main' } });
  }, [dispatch]);

  const handleFloatMainBottom = useCallback(() => {
    dispatch({
      type: 'FLOAT_FROM_SLOT',
      slot: MAIN_BOTTOM_SLOT,
      canvasSize: getCanvasSize(),
    });
  }, [dispatch, getCanvasSize]);

  const handleCollapseMainBottomToPill = useCallback(() => {
    dispatch({
      type: 'FLOAT_FROM_SLOT',
      slot: MAIN_BOTTOM_SLOT,
      collapsed: true,
      canvasSize: getCanvasSize(),
    });
  }, [dispatch, getCanvasSize]);

  const handleCloseMainBottom = useCallback(() => {
    dispatch({ type: 'CLOSE_SLOT', slot: MAIN_BOTTOM_SLOT });
  }, [dispatch]);

  const hasMain = mainNode != null;
  const mainData = mainNode?.data ?? null;
  const mainBottomData = mainBottomNode?.data ?? null;
  const activeSubData = activeSubNode?.data ?? null;

  const mainSplit = usePaneSplitActions(mainData, MAIN_SLOT);
  const mainBottomSplit = usePaneSplitActions(mainBottomData, MAIN_BOTTOM_SLOT);
  const subSplit = usePaneSplitActions(activeSubData, SUB_SLOT);

  const resolvedSubWidth = Math.min(subWidth, getSubPaneMaxWidth(canvasWidth, isOverlaySub));

  useEffect(() => {
    if (!isOverlaySub || activeSubNode == null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      if (
        event.target instanceof Element &&
        event.target.closest('[role="menu"], [role="dialog"]')
      ) {
        return;
      }
      handleCloseSub();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeSubNode, handleCloseSub, isOverlaySub]);

  const handleStartSubResize = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startWidth = resolvedSubWidth;
      const maxAllowed = getSubPaneMaxWidth(canvasWidth, isOverlaySub);

      let latestWidth = startWidth;
      startPointerSession({
        pointerId: e.pointerId,
        origin: { x: e.clientX, y: e.clientY },
        dragThreshold: 0,
        onMove: (_moveEvent, { dx }) => {
          latestWidth = Math.round(clamp(startWidth - dx, MIN_SUB_PANE_WIDTH, maxAllowed));
          setDraggingSubWidth(latestWidth);
        },
        onCleanup: () => {
          if (latestWidth !== startWidth) {
            setStoredSubWidth(latestWidth);
          }
          setDraggingSubWidth(null);
        },
      });
    },
    [canvasWidth, isOverlaySub, resolvedSubWidth, setStoredSubWidth, startPointerSession],
  );

  const hasSub = subHistory != null;
  const mainFrameContext = useMemo<PaneFrameContextValue>(
    () => ({
      showTopFocusLine: true,
      headerLeading: <SidebarToggleButton />,
      headerTrailing: hasMain ? (
        <PaneLayoutMenu
          onFloat={handleFloatMain}
          onCollapseToPill={handleCollapseMainToPill}
          onEnterTiled={handleEnterTiled}
          onMoveToSub={!hasSub ? handleMoveMainToSub : undefined}
          onSwapMainSub={hasSub ? handleSwapWithMain : undefined}
          {...mainSplit}
        />
      ) : undefined,
    }),
    [
      handleCollapseMainToPill,
      handleEnterTiled,
      handleFloatMain,
      handleMoveMainToSub,
      handleSwapWithMain,
      hasSub,
      hasMain,
      mainSplit,
    ],
  );

  const mainBottomFrameContext = useMemo<PaneFrameContextValue>(
    () => ({
      onClose: handleCloseMainBottom,
      showTopFocusLine: true,
      headerTrailing: (
        <PaneLayoutMenu
          onSwapVertical={handleSwapMainVertical}
          onFloat={handleFloatMainBottom}
          onCollapseToPill={handleCollapseMainBottomToPill}
          {...mainBottomSplit}
        />
      ),
    }),
    [
      handleCloseMainBottom,
      handleCollapseMainBottomToPill,
      handleFloatMainBottom,
      handleSwapMainVertical,
      mainBottomSplit,
    ],
  );

  const subFrameContext = useMemo<PaneFrameContextValue>(
    () => ({
      onClose: handleCloseSub,
      showTopFocusLine: true,
      headerTrailing: subHistory ? (
        <SubPaneHeaderControls
          sub={subHistory}
          hasMain={hasMain}
          onBack={handleSubBack}
          onForward={handleSubForward}
          onJump={handleJumpSub}
          onClearHistory={handleClearSubHistory}
          onFloatCurrent={handleFloatCurrentSub}
          onCollapseCurrentToPill={handleCollapseCurrentSubToPill}
          onEnterTiled={handleEnterTiled}
          onMoveToMain={handleMoveSubToMain}
          onSwapWithMain={handleSwapWithMain}
          {...subSplit}
        />
      ) : undefined,
    }),
    [
      handleCloseSub,
      handleClearSubHistory,
      handleCollapseCurrentSubToPill,
      handleEnterTiled,
      handleFloatCurrentSub,
      handleJumpSub,
      handleMoveSubToMain,
      handleSubBack,
      handleSubForward,
      handleSwapWithMain,
      hasMain,
      subHistory,
      subSplit,
    ],
  );

  const isMainFocused = effectiveFocus.kind === 'main' || effectiveFocus.kind === 'main-bottom';

  return (
    <div className="MainSubPaneLayout relative flex h-full w-full overflow-hidden">
      <main
        className={clsx(
          'bg-pane-bg relative flex h-full min-w-0 flex-1 flex-col overflow-hidden transition-shadow duration-150',
          activeSubNode &&
            !isOverlaySub && [
              'z-1',
              isMainFocused ? 'shadow-pane-edge-active' : 'shadow-pane-edge',
            ],
        )}
      >
        <VerticalSplitView
          target={MAIN_SPLIT_TARGET}
          bottomRatio={mainBottomRatio}
          variant="main"
          top={
            <PaneFrameContext value={mainFrameContext}>
              {mainNode ? (
                <PaneView key={mainNode.instanceId} node={mainNode} slot={{ kind: 'main' }} />
              ) : (
                <PaneProvider instanceId="default-main" slot={{ kind: 'main' }}>
                  {defaultPane ?? <PaneEmpty />}
                </PaneProvider>
              )}
            </PaneFrameContext>
          }
          bottom={
            mainBottomNode && (
              <PaneFrameContext value={mainBottomFrameContext}>
                <PaneView
                  key={mainBottomNode.instanceId}
                  node={mainBottomNode}
                  slot={{ kind: 'main-bottom' }}
                />
              </PaneFrameContext>
            )
          }
        />
      </main>

      {activeSubNode && (
        <>
          {isOverlaySub && (
            <div
              aria-hidden
              onClick={handleCloseSub}
              className="bg-surface-backdrop z-sub-overlay absolute inset-0"
            />
          )}
          <aside
            style={{ width: resolvedSubWidth }}
            className={clsx(
              'bg-pane-bg border-border-pane pane-padding-compact flex h-full shrink-0 flex-col border-l',
              isOverlaySub
                ? 'animate-pane-pop-in z-sub-overlay absolute inset-y-0 right-0 shadow-xl'
                : 'relative',
            )}
          >
            <div
              data-sub-resize-handle
              onPointerDown={handleStartSubResize}
              onDoubleClick={() => setStoredSubWidth(DEFAULT_SUB_PANE_WIDTH)}
              className="hover:bg-brand-strong/60 z-sub-overlay absolute inset-y-0 -left-1 w-2 cursor-col-resize transition-colors"
            />
            <PaneFrameContext value={subFrameContext}>
              <PaneView
                key={activeSubNode.instanceId}
                node={activeSubNode}
                slot={{ kind: 'sub' }}
              />
            </PaneFrameContext>
          </aside>
        </>
      )}
    </div>
  );
};
