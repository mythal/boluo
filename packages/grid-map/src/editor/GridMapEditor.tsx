import type { ColorVision } from '@boluo/color';
import { createMapDisplay } from '../vision';
import { MapDisplayContext } from './display';
import { Button } from '@boluo/ui/Button';
import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import clsx from 'clsx';
import {
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useIntl } from 'react-intl';
import type * as ViewerModule from '../viewer3d/GridMap3D';
import { type Command } from '../command';
import type { CommandAllowed, Edited, History, HistoryEdit, HistoryStep } from '../history';
import { nudgeTarget } from '../geometry';
import { type MapNote, collectMapNotes } from '../notes';
import {
  type AppendedLog,
  type LogActor,
  type MapLogEntry,
  appendGmModeLog,
  appendUnmaskLog,
} from '../log';
import {
  type Color,
  type GridMap,
  type LayerId,
  type Point,
  cellKey,
  isInside,
  viewableLayers,
  withoutMasks,
} from '../model';
import {
  type ResizeAnchor,
  clearSelection,
  duplicateSelection,
  fillSelection,
  moveSelection,
  moveSelectionToLayer,
  resizeGridMap,
  resizeOffset,
  updateCellsText,
} from '../operations';
import { colorForDigit } from '../presets';
import { emptySelection, selectAll } from '../selection';
import { fitAreaForMarginNotes, locateAreaForMarginMode, marginRailMode } from './marginLayout';
import { GmModeModal } from './GmModeModal';
import { HelpButton } from './HelpButton';
import { renderGridMapImage } from './image';
import { type LaserStroke, LaserTracker, type PeerLaser } from './laser';
import { layoutFor } from './layout';
import { MapCanvas } from './MapCanvas';
import { MapLogMenu } from './MapLogMenu';
import { uiMessages } from './messages';
import { NotesSheet } from './NotesSheet';
import { PanelTabs } from './PanelTabs';
import { type PeerCursor } from './render';
import { ResizeMapMenu } from './ResizeMapMenu';
import { rulerHeaderSize } from './rulers';
import { TooltipGroup } from './Tooltip';
import { ViewMenu } from './ViewMenu';
import {
  Card,
  NotesButton,
  type PanelMode,
  PropertiesPanel,
  SelectionActions,
  StatusHint,
  ToolOptions,
  Toolbar,
  ZoomControls,
} from './panels';
import {
  DEFAULT_LAYER_SHIFT,
  DEFAULT_VIEW,
  type EditAction,
  type EditorAction,
  type EditorState,
  type LayerShiftMode,
  type Modifiers,
  TOOLS,
  TOOL_SHORTCUTS,
  type View,
  allowedInView,
  applyEdit,
  applyHistoryEdit,
  createEditorState,
  editorReducer,
  fitView,
  isViewTool,
  effectivePaintTarget,
  noModifiers,
  otherTarget,
  visibleLayers,
  zoomView,
} from './state';
import { TwemojiCache } from './twemoji';
import { usePanelTabs } from './usePanelTabs';
import { useViewportInsets } from './useViewportInsets';

type LayerShiftProps =
  | { layerShift: LayerShiftMode; onLayerShiftChange: (mode: LayerShiftMode) => void }
  | { layerShift?: never; onLayerShiftChange?: never };

export interface GridMapEditorHandle {
  /** An image of the whole map, in 2D or from the angle of the open 3D view. */
  renderImage: () => Promise<Blob>;
}

export type GridMapEditorProps = LayerShiftProps & {
  colorVision?: ColorVision;
  ref?: Ref<GridMapEditorHandle>;
  /** Changing its contents replaces the working map. Undo then skips cells changed since. */
  map: GridMap;
  /** External undo history, kept in sync when the caller owns undo/redo. */
  history?: History;
  initialLayer?: LayerId;
  /** Reports the working map, including local edits, log entries and resizes. */
  onMapChange?: (map: GridMap) => void;
  readOnly?: boolean;
  actor?: LogActor;
  /** A caller which keeps the map itself returns the outcome, which then becomes the working map. */
  onCommand?: (command: Command) => Edited | void;
  /** Replaces the editor's own undo and redo. */
  onHistoryStep?: (step: HistoryStep, isAllowed: CommandAllowed) => HistoryEdit;
  onLog?: (entry: MapLogEntry, immediate?: boolean) => void;
  onResize?: (width: number, height: number, anchor: ResizeAnchor) => void;
  onGmModeChange?: (gmMode: boolean) => void;
  /** Must end with `/`. */
  twemojiBaseUrl?: string;
  banner?: ReactNode;
  onHoverChange?: (cell: Point | null) => void;
  peers?: readonly PeerCursor[];
  laserColor?: Color;
  onLaserChange?: (stroke: LaserStroke | null, immediate?: boolean) => void;
  peerLasers?: readonly PeerLaser[];
  overlayClassName?: string;
  className?: string;
};

const NO_PEERS: readonly PeerCursor[] = [];
const NO_PEER_LASERS: readonly PeerLaser[] = [];
const DEFAULT_ACTOR: LogActor = { id: 'local', name: 'Editor' };
const NOTICE_MS = 4000;
const MIN_SIDE_PANEL_WIDTH = 560;
/**
 * Wide enough for the options of any tool beside the toolbar. With the side panel closed the
 * toolbar and the options of the text tool hold what the panel would.
 */
const MIN_ONE_ROW_TOOLS_WIDTH = { 'side-open': 930, 'side-closed': 1340 } as const;
const MIN_TOUCH_HEIGHT_TO_OPEN_SIDE_PANEL = 480;
const MAX_TAB_PANEL_HEIGHT = 320;
const TAB_PANEL_VERTICAL_CLEARANCE = 16;

const TOOL_BY_KEY = new Map(TOOLS.map((tool) => [TOOL_SHORTCUTS[tool].toLowerCase(), tool]));

const useEditorState = (
  init: () => EditorState,
  readOnly: boolean,
  actor: LogActor,
  onCommand: GridMapEditorProps['onCommand'],
  onHistoryStep: GridMapEditorProps['onHistoryStep'],
  onLog: ((entry: MapLogEntry, immediate?: boolean) => void) | undefined,
) => {
  const [state, setState] = useState(init);
  const stateRef = useRef(state);
  const readOnlyRef = useRef(readOnly);
  const actorRef = useRef(actor);
  const onCommandRef = useRef(onCommand);
  const onHistoryStepRef = useRef(onHistoryStep);
  const onLogRef = useRef(onLog);
  useLayoutEffect(() => {
    readOnlyRef.current = readOnly;
    actorRef.current = actor;
    onCommandRef.current = onCommand;
    onHistoryStepRef.current = onHistoryStep;
    onLogRef.current = onLog;
  }, [readOnly, actor, onCommand, onHistoryStep, onLog]);
  // Runs the reducer outside React so each change is reported exactly once.
  const dispatch = useCallback((action: EditorAction) => {
    const prev = stateRef.current;
    let next: EditorState;
    const recordLog = (appended: AppendedLog | null, immediate: boolean) => {
      if (appended == null) return;
      next = { ...next, map: { ...next.map, log: appended.log } };
      onLogRef.current?.(appended.entry, immediate);
    };
    if (action.type === 'edit') {
      if (readOnlyRef.current) return;
      const { edit } = action;
      const stepOutside = onHistoryStepRef.current;
      let unmasked: readonly Point[];
      if (stepOutside != null && (edit.type === 'undo' || edit.type === 'redo')) {
        const edited = stepOutside(edit.type, allowedInView(prev.gmMode));
        ({ state: next, unmasked } = applyHistoryEdit(prev, edited));
      } else {
        const result = applyEdit(prev, edit);
        ({ state: next, unmasked } = result);
        if (result.command != null) {
          next = { ...next, ...onCommandRef.current?.(result.command) };
        }
      }
      if (unmasked.length > 0) {
        recordLog(appendUnmaskLog(next.map.log, actorRef.current, unmasked), false);
      }
    } else {
      next = editorReducer(prev, action);
      if (next.gmMode && !prev.gmMode) {
        recordLog(appendGmModeLog(next.map.log, actorRef.current), true);
      }
    }
    if (next === prev) return;
    stateRef.current = next;
    setState(next);
  }, []);
  return [state, dispatch] as const;
};

export const GridMapEditor: FC<GridMapEditorProps> = ({
  ref,
  colorVision,
  map: mapProp,
  history: historyProp,
  initialLayer,
  onMapChange,
  readOnly = false,
  actor = DEFAULT_ACTOR,
  onCommand,
  onHistoryStep,
  onLog,
  onResize,
  onGmModeChange,
  twemojiBaseUrl,
  banner,
  onHoverChange,
  peers = NO_PEERS,
  laserColor,
  onLaserChange,
  peerLasers = NO_PEER_LASERS,
  overlayClassName,
  className,
  layerShift: layerShiftProp,
  onLayerShiftChange,
}) => {
  const isTouch = useIsTouch();
  const [state, dispatch] = useEditorState(
    () => ({
      ...createEditorState(mapProp, initialLayer),
      ...(historyProp != null ? { history: historyProp } : {}),
    }),
    readOnly,
    actor,
    onCommand,
    onHistoryStep,
    onLog,
  );
  const [selectedNoteCell, setSelectedNoteCell] = useState<Point | null>(null);
  const [prevTool, setPrevTool] = useState(state.tool);
  if (state.tool !== prevTool) {
    setPrevTool(state.tool);
    setSelectedNoteCell(null);
  }
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const [gmModalOpen, setGmModalOpen] = useState(false);
  const gmConfirmedRef = useRef(false);
  const lastMapProp = useRef(mapProp);
  const lastHistoryProp = useRef(historyProp);
  const replaceMap = useEffectEvent((map: GridMap, history?: History) =>
    dispatch({ type: 'replaceMap', map, history }),
  );
  useLayoutEffect(() => {
    if (mapProp === lastMapProp.current && historyProp === lastHistoryProp.current) return;
    lastMapProp.current = mapProp;
    lastHistoryProp.current = historyProp;
    replaceMap(mapProp, historyProp);
  }, [mapProp, historyProp]);
  useLayoutEffect(() => {
    onMapChange?.(state.map);
  }, [state.map, onMapChange]);
  const notifyGmMode = useEffectEvent((gmMode: boolean) => onGmModeChange?.(gmMode));
  useEffect(() => {
    notifyGmMode(readOnly ? false : state.gmMode);
  }, [state.gmMode, readOnly]);
  useEffect(() => {
    if (readOnly && state.gmMode) {
      dispatch({ type: 'setGmMode', gmMode: false });
    }
  }, [readOnly, state.gmMode, dispatch]);

  const display = useMemo(() => createMapDisplay(colorVision), [colorVision]);
  const emoji = useMemo(() => new TwemojiCache(twemojiBaseUrl), [twemojiBaseUrl]);
  const [hover, setHover] = useState<Point | null>(null);
  const intl = useIntl();
  const [moveCancelledAt, setMoveCancelledAt] = useState<number | null>(null);
  useEffect(() => {
    if (moveCancelledAt == null) return;
    const timer = window.setTimeout(() => setMoveCancelledAt(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [moveCancelledAt]);
  const changeHover = useCallback(
    (cell: Point | null) => {
      setHover(cell);
      onHoverChange?.(cell);
    },
    [onHoverChange],
  );
  // Someone drawing with the laser shows where they are by that.
  const peerCursors = useMemo(() => {
    const drawing = new Set(peerLasers.filter(({ stroke }) => !stroke.done).map(({ id }) => id));
    const visible = peers.filter(
      (peer) => isInside(state.map, peer.x, peer.y) && !drawing.has(peer.id),
    );
    return display.isEnabled
      ? visible.map((peer) => ({ ...peer, color: display.color(peer.color) }))
      : visible;
  }, [state.map, peers, peerLasers, display]);
  const shownLasers = useMemo(
    () =>
      display.isEnabled
        ? peerLasers.map((laser) => ({ ...laser, color: display.color(laser.color) }))
        : peerLasers,
    [display, peerLasers],
  );
  const [modifiers, setModifiers] = useState<Modifiers>(noModifiers);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [localLayerShift, setLocalLayerShift] = useState(DEFAULT_LAYER_SHIFT);
  const layerShift = layerShiftProp ?? localLayerShift;
  const changeLayerShift = onLayerShiftChange ?? setLocalLayerShift;
  const [sidePanelOverride, setSidePanelOverride] = useState<boolean | null>(null);
  const [sidePanelOpenByDefault, setSidePanelOpenByDefault] = useState(true);
  const [locateHighlight, setLocateHighlight] = useState<readonly Point[] | null>(null);
  const [notesSheetOpen, setNotesSheetOpen] = useState(false);
  const [notesSheetEditing, setNotesSheetEditing] = useState(false);
  useEffect(() => {
    if (locateHighlight == null) return;
    const timer = window.setTimeout(() => setLocateHighlight(null), 2000);
    return () => window.clearTimeout(timer);
  }, [locateHighlight]);
  const {
    rulerInsets,
    area,
    viewportWidth,
    viewportHeight,
    visibleArea,
    setViewport,
    setOverlay,
    setTopBar,
    setPanel,
    setBottomBar,
  } = useViewportInsets(overlayClassName);
  const narrow = viewportWidth != null && viewportWidth < MIN_SIDE_PANEL_WIDTH;
  const toolbarAtBottom = narrow;
  const sidePanelOpen = viewportWidth != null && (sidePanelOverride ?? sidePanelOpenByDefault);
  const panelMode: PanelMode = readOnly
    ? 'none'
    : narrow
      ? 'tabs'
      : sidePanelOpen
        ? 'side-open'
        : 'side-closed';
  const { tab: panelTab, changeTab: changePanelTab } = usePanelTabs(
    state,
    dispatch,
    panelMode === 'tabs',
  );
  const tabPanelMaxHeight = Math.min(
    MAX_TAB_PANEL_HEIGHT,
    Math.max(0, (viewportHeight ?? 0) - (area?.y ?? 0) - TAB_PANEL_VERTICAL_CLEARANCE),
  );
  const isSmallScreen = viewportWidth != null && marginRailMode(viewportWidth) === 'none';
  const [prevViewportWidth, setPrevViewportWidth] = useState(viewportWidth);
  if (viewportWidth != null && viewportWidth !== prevViewportWidth) {
    setPrevViewportWidth(viewportWidth);
    // Only when the width changes: an on-screen keyboard changes the height alone, and closing the
    // panel then would remove the input being typed in.
    setSidePanelOpenByDefault(
      !isTouch || (viewportHeight ?? 0) >= MIN_TOUCH_HEIGHT_TO_OPEN_SIDE_PANEL,
    );
    if (!isSmallScreen) {
      setSelectedNoteCell(null);
      setNotesSheetOpen(false);
      setNotesSheetEditing(false);
    }
  }
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);
  const focusTextOnMountRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const { map, layer, selection, hiddenLayers, gmMode } = state;
  const [viewer, setViewer] = useState<typeof ViewerModule | 'loading' | 'failed' | null>(null);
  const Viewer = typeof viewer === 'object' ? viewer?.GridMap3D : null;
  const suspended = viewer === 'loading' || Viewer != null;
  const [viewerFocus, setViewerFocus] = useState<string | null>(null);
  const [laserTracker] = useState(() => new LaserTracker());
  const viewMenuButtonRef = useRef<HTMLButtonElement>(null);
  const viewerPose = useRef<string | null>(null);
  const viewerRef = useRef<ViewerModule.GridMap3DHandle>(null);
  const cancelOngoingGestureRef = useRef<(() => void) | null>(null);
  const openViewer = () => {
    cancelOngoingGestureRef.current?.();
    setSpaceHeld(false);
    setViewer('loading');
  };
  const failViewer = useCallback(() => setViewer('failed'), []);
  const exitViewer = () => {
    setViewer(null);
    requestAnimationFrame(() => viewMenuButtonRef.current?.focus());
  };
  useEffect(() => {
    if (viewer !== 'loading') return;
    let cancelled = false;
    void import('../viewer3d/GridMap3D').then(
      (module) => {
        if (!cancelled) setViewer(module);
      },
      () => {
        if (!cancelled) failViewer();
      },
    );
    return () => {
      cancelled = true;
    };
  }, [viewer, failViewer]);
  const effectiveGmMode = !readOnly && gmMode;
  useImperativeHandle(
    ref,
    () => ({
      renderImage: () =>
        viewerRef.current?.capture() ??
        renderGridMapImage(map, { twemojiBaseUrl, gmMode: effectiveGmMode }),
    }),
    [map, twemojiBaseUrl, effectiveGmMode],
  );
  const [prevReadOnly, setPrevReadOnly] = useState(readOnly);
  if (readOnly !== prevReadOnly) {
    setPrevReadOnly(readOnly);
    if (readOnly && gmModalOpen) setGmModalOpen(false);
    if (readOnly && notesSheetEditing) setNotesSheetEditing(false);
  }
  const gmModalVisible = gmModalOpen && !readOnly;
  const layers = useMemo(
    () => visibleLayers(map, hiddenLayers, effectiveGmMode),
    [map, hiddenLayers, effectiveGmMode],
  );
  const switchableLayers = useMemo(
    () => viewableLayers(map, effectiveGmMode),
    [map, effectiveGmMode],
  );
  const moveTargetLayers = useMemo(
    () =>
      switchableLayers.filter(
        (candidate) => candidate.id !== layer && (effectiveGmMode || candidate.kind !== 'mask'),
      ),
    [switchableLayers, layer, effectiveGmMode],
  );

  const setTextInput = useCallback((input: HTMLTextAreaElement | null) => {
    if (input == null) return;
    textInputRef.current = input;
    if (focusTextOnMountRef.current) {
      focusTextOnMountRef.current = false;
      input.focus();
      input.select();
    }
    return () => {
      if (textInputRef.current === input) textInputRef.current = null;
    };
  }, []);

  const focusTextInput = () => {
    const input = textInputRef.current;
    if (input != null) {
      input.focus();
      input.select();
    } else {
      focusTextOnMountRef.current = true;
      changePanelTab('text');
      dispatch({ type: 'setTextMode', mode: 'text' });
    }
  };

  useEffect(() => {
    const update = (event: KeyboardEvent) =>
      setModifiers({
        shift: event.shiftKey,
        alt: event.altKey,
        ctrl: event.ctrlKey || event.metaKey,
      });
    const reset = () => {
      setModifiers(noModifiers);
      setSpaceHeld(false);
    };
    window.addEventListener('keydown', update);
    window.addEventListener('keyup', update);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', update);
      window.removeEventListener('keyup', update);
      window.removeEventListener('blur', reset);
    };
  }, []);

  const viewRef = useRef(view);
  const flushLiveViewRef = useRef<(() => View | null) | null>(null);
  useLayoutEffect(() => {
    viewRef.current = view;
  }, [view]);
  const updateView = useCallback((next: View | ((current: View) => View)) => {
    const live = flushLiveViewRef.current?.();
    setView((current) => {
      const base = live ?? current;
      return typeof next === 'function' ? next(base) : next;
    });
  }, []);

  const zoomAtCenter = useCallback(
    (factor: number) => {
      const visible = visibleArea();
      if (visible == null) return;
      const x = visible.x + visible.width / 2;
      const y = visible.y + visible.height / 2;
      updateView((current) => zoomView(current, factor, x, y));
    },
    [visibleArea, updateView],
  );

  const notes = useMemo(
    () => collectMapNotes(layers, effectiveGmMode, map.grid),
    [layers, effectiveGmMode, map.grid],
  );
  if (notesSheetOpen && notes.length === 0 && !notesSheetEditing) {
    setNotesSheetOpen(false);
  }

  const compactNotesButton = viewportWidth != null && viewportWidth < 380;

  const fit = useCallback(() => {
    const visible = visibleArea();
    if (visible == null) return;
    const header = rulerHeaderSize(map);
    const targetArea = fitAreaForMarginNotes(visible, map, header, notes.length > 0);
    updateView(fitView(map, targetArea, header));
  }, [map, visibleArea, notes.length, updateView]);

  const edit = (action: EditAction) => dispatch({ type: 'edit', edit: action });

  const focusEditor = useCallback(() => rootRef.current?.focus({ preventScroll: true }), []);

  const prevNotesSheetOpenRef = useRef(false);
  useEffect(() => {
    const wasOpen = prevNotesSheetOpenRef.current;
    prevNotesSheetOpenRef.current = notesSheetOpen;
    if (wasOpen && !notesSheetOpen) {
      focusEditor();
    }
  }, [notesSheetOpen, focusEditor]);

  const enterGmMode = useCallback(() => {
    if (readOnly) return;
    gmConfirmedRef.current = true;
    dispatch({ type: 'setGmMode', gmMode: true });
  }, [readOnly, dispatch]);

  const handleToggleGmMode = useCallback(() => {
    if (readOnly) return;
    if (gmMode) {
      dispatch({ type: 'setGmMode', gmMode: false });
      focusEditor();
      return;
    }
    if (gmConfirmedRef.current) {
      enterGmMode();
      focusEditor();
    } else {
      setGmModalOpen(true);
    }
  }, [readOnly, gmMode, dispatch, enterGmMode, focusEditor]);

  const setColor = useCallback(
    (color: Color, other: boolean) => {
      const target = other ? otherTarget(state.paintTarget) : state.paintTarget;
      dispatch({ type: 'setColor', target, color });
    },
    [dispatch, state.paintTarget],
  );

  const handleResize = useCallback(
    (width: number, height: number, anchor: ResizeAnchor) => {
      const next = resizeGridMap(map, width, height, anchor);
      if (next === map) return;
      const { dx, dy } = resizeOffset(map, width, height, anchor);
      if (dx !== 0 || dy !== 0) {
        const layout = layoutFor(map);
        updateView((current) => {
          const origin = layout.center(current, { x: 0, y: 0 });
          const shifted = layout.center(current, { x: dx, y: dy });
          return {
            ...current,
            x: current.x - (shifted.x - origin.x),
            y: current.y - (shifted.y - origin.y),
          };
        });
      }
      dispatch({ type: 'replaceMap', map: next });
      onResize?.(width, height, anchor);
    },
    [dispatch, map, onResize, updateView],
  );

  const highlightCells = locateHighlight ?? undefined;

  const handleLocateNote = useCallback(
    (note: MapNote): Point => {
      setLocateHighlight(note.points);
      const visible = visibleArea();
      const first = note.points[0];
      if (visible == null || visible.width <= 0 || visible.height <= 0) {
        return first;
      }
      const canvasWidth = rootRef.current?.clientWidth ?? visible.width;
      const mode = marginRailMode(canvasWidth);
      const corridor = locateAreaForMarginMode(visible, mode);
      const layout = layoutFor(map);
      const live = flushLiveViewRef.current?.() ?? null;
      const currentView = live ?? viewRef.current;
      const inViewPoint = note.points.find((point) => {
        const center = layout.center(currentView, point);
        return (
          center.x >= corridor.x &&
          center.x <= corridor.x + corridor.width &&
          center.y >= corridor.y &&
          center.y <= corridor.y + corridor.height
        );
      });
      if (inViewPoint != null) {
        if (live != null) {
          viewRef.current = live;
          setView(live);
        }
        return inViewPoint;
      }
      const center = layout.center(currentView, first);
      const targetX = corridor.x + corridor.width / 2;
      const targetY = corridor.y + corridor.height / 2;
      const next = {
        ...currentView,
        x: currentView.x + (targetX - center.x),
        y: currentView.y + (targetY - center.y),
      };
      viewRef.current = next;
      setView(next);
      return first;
    },
    [map, visibleArea],
  );

  const selectNoteFromSheet = useCallback(
    (note: MapNote) => {
      setSelectedNoteCell(handleLocateNote(note));
      setNotesSheetOpen(false);
      setNotesSheetEditing(false);
    },
    [handleLocateNote],
  );

  const closeNotesSheet = useCallback(() => {
    setNotesSheetOpen(false);
    setNotesSheetEditing(false);
  }, []);

  const handleEditCellText = useCallback(
    (layerId: LayerId, text: string, points: readonly Point[]) => {
      dispatch({
        type: 'edit',
        edit: {
          type: 'execute',
          revision: state.mapRevision,
          command: updateCellsText(map, layerId, points, text, effectiveGmMode),
        },
      });
    },
    [dispatch, state.mapRevision, map, effectiveGmMode],
  );

  const clearCurrentSelection = () =>
    edit({
      type: 'execute',
      revision: state.mapRevision,
      command: clearSelection(map, layer, selection, effectiveGmMode),
    });

  // Shortcuts work only while the editor itself has focus, which a clicked button would keep.
  const returnFocusAfterClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const clickedWithKeyboard = event.detail === 0;
    if (suspended || clickedWithKeyboard) return;
    const control = (event.target as Element).closest('button, input[type="radio"]');
    if (control == null) return;
    const isInPortal = !event.currentTarget.contains(control);
    const isInDialog = control.closest('[role="dialog"], [role="alertdialog"]') != null;
    const opensMenu = control.getAttribute('aria-expanded') === 'false';
    const hasMovedFocusItself = document.activeElement !== control;
    if (isInPortal || isInDialog || opensMenu || hasMovedFocusItself) return;
    focusEditor();
  };

  const selectionActions = (
    <SelectionActions
      bgColor={state.colors.bg}
      fgColor={state.colors.fg}
      targetLayers={moveTargetLayers}
      onDuplicate={() =>
        edit({
          type: 'execute',
          revision: state.mapRevision,
          ...duplicateSelection(map, layer, selection, effectiveGmMode),
        })
      }
      onFill={(target) =>
        edit({
          type: 'execute',
          revision: state.mapRevision,
          command: fillSelection(
            map,
            layer,
            selection,
            { [target]: state.colors[target] },
            effectiveGmMode,
          ),
        })
      }
      onMoveToLayer={(targetLayer) => {
        const command = moveSelectionToLayer(map, layer, targetLayer, selection, effectiveGmMode);
        if (command == null) return;
        edit({
          type: 'execute',
          revision: state.mapRevision,
          command,
          layer: targetLayer,
        });
      }}
      onClear={clearCurrentSelection}
      onDeselect={() => dispatch({ type: 'setSelection', selection: emptySelection })}
      onDone={focusEditor}
    />
  );

  const togglePanel = useCallback(() => {
    setSidePanelOverride(!sidePanelOpen);
  }, [sidePanelOpen]);

  const viewerMoveCommand = (layerId: LayerId, from: Point, to: Point) => {
    // Moved off the map, a cell is only removed.
    if (!isInside(map, to.x, to.y)) return null;
    const cell = new Set([cellKey(from.x, from.y)]);
    return moveSelection(map, layerId, cell, from, to, false, effectiveGmMode).command;
  };
  const viewerMover = {
    canMove: (...move: Parameters<typeof viewerMoveCommand>) => viewerMoveCommand(...move) != null,
    move: (...move: Parameters<typeof viewerMoveCommand>) => {
      const command = viewerMoveCommand(...move);
      edit({ type: 'execute', revision: state.mapRevision, command });
    },
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (gmModalVisible || event.target !== event.currentTarget || event.defaultPrevented) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const key = event.key;
    const handled = (): void => event.preventDefault();

    if (ctrl && !readOnly) {
      const lower = key.toLowerCase();
      if (lower === 'z') {
        edit({ type: event.shiftKey ? 'redo' : 'undo' });
        return handled();
      }
      if (lower === 'y') {
        edit({ type: 'redo' });
        return handled();
      }
      if (lower === 'a') {
        dispatch({ type: 'setSelection', selection: selectAll(map) });
        return handled();
      }
    }

    if (key === ' ') {
      setSpaceHeld(true);
      return handled();
    }
    if (key.startsWith('Arrow')) {
      const dx = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
      const dy = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0;
      if (selection.size > 0 && !readOnly) {
        const origin = { x: 0, y: 0 };
        const nudgeLayers =
          state.tool === 'move' && state.moveLayerMode === 'all'
            ? withoutMasks(layers).map(({ id }) => id)
            : layer;
        edit({
          type: 'execute',
          revision: state.mapRevision,
          ...moveSelection(
            map,
            nudgeLayers,
            selection,
            origin,
            nudgeTarget(map.grid, dx, dy),
            ctrl,
            effectiveGmMode,
          ),
        });
      } else {
        updateView((current) => ({
          ...current,
          x: current.x - dx * current.cellSize,
          y: current.y - dy * current.cellSize,
        }));
      }
      return handled();
    }
    if (readOnly) {
      const tool = ctrl || event.altKey ? undefined : TOOL_BY_KEY.get(key.toLowerCase());
      if (tool != null && isViewTool(tool)) {
        dispatch({ type: 'setTool', tool });
        return handled();
      }
      return;
    }
    if (key === 'Escape') {
      if (selection.size === 0) changePanelTab(null);
      dispatch({ type: 'setSelection', selection: emptySelection });
      return handled();
    }
    if (key === 'Enter') {
      focusTextInput();
      return handled();
    }
    if (key === 'Delete' || key === 'Backspace') {
      clearCurrentSelection();
      return handled();
    }
    if (ctrl || event.altKey) return;
    if (key === '+' || key === '=') {
      dispatch({ type: 'setBrushSize', size: state.brushSize + 1 });
      return handled();
    }
    if (key === '-' || key === '_') {
      dispatch({ type: 'setBrushSize', size: state.brushSize - 1 });
      return handled();
    }
    if (key === '[' || key === ']') {
      const index = switchableLayers.findIndex(({ id }) => id === layer);
      const next = switchableLayers[index + (key === ']' ? 1 : -1)];
      if (next != null) dispatch({ type: 'setLayer', layer: next.id });
      return handled();
    }
    // Use the physical key, since Shift changes the character (Shift+1 is "!").
    const digit = /^Digit([0-9])$/.exec(event.code)?.[1];
    if (digit != null) {
      const target = effectivePaintTarget(state, { shift: event.shiftKey });
      const color = event.repeat ? null : colorForDigit(Number(digit), state.colors[target]);
      if (color != null) dispatch({ type: 'setColor', target, color });
      return handled();
    }
    const tool = TOOL_BY_KEY.get(key.toLowerCase());
    if (tool != null) {
      dispatch({ type: 'setTool', tool });
      return handled();
    }
  };

  const handleKeyUp = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === ' ') setSpaceHeld(false);
    // On Windows, releasing Alt alone moves focus to the browser menu.
    if (event.key === 'Alt') event.preventDefault();
  };

  // Under the toolbar for every tool or for none, so that no tool moves the map's top edge.
  const optionsBelow =
    viewportWidth != null &&
    (panelMode === 'side-open' || panelMode === 'side-closed') &&
    viewportWidth < MIN_ONE_ROW_TOOLS_WIDTH[panelMode];
  // On a narrow screen they are over the toolbar, which is at the bottom.
  const optionsApart = optionsBelow || panelMode === 'tabs';
  const tools = (
    <div
      className={clsx(
        'flex gap-2',
        optionsApart
          ? ['items-start', toolbarAtBottom ? 'flex-col-reverse' : 'flex-col']
          : ['items-stretch', toolbarAtBottom ? 'flex-wrap-reverse' : 'flex-wrap'],
      )}
    >
      <Toolbar
        state={state}
        dispatch={dispatch}
        panelMode={panelMode}
        readOnly={readOnly}
        onTogglePanel={togglePanel}
        onToggleGmMode={handleToggleGmMode}
        onDone={focusEditor}
      />
      {(!readOnly || state.tool === 'laser') && (
        <ToolOptions
          state={state}
          dispatch={dispatch}
          panelMode={panelMode}
          onColor={setColor}
          dense={optionsApart}
          twemojiBaseUrl={twemojiBaseUrl}
          textInputRef={setTextInput}
          onDone={focusEditor}
        />
      )}
    </div>
  );

  const editor = (
    <TooltipGroup>
      <div
        ref={rootRef}
        tabIndex={0}
        onKeyDown={
          suspended
            ? (event) => {
                if (event.key === 'Escape') exitViewer();
              }
            : handleKeyDown
        }
        onKeyUp={suspended ? undefined : handleKeyUp}
        onClick={returnFocusAfterClick}
        onBlur={(event) => {
          if (event.target === event.currentTarget) setSpaceHeld(false);
        }}
        className={clsx(
          'GridMapEditor bg-surface-canvas text-text-primary relative isolate h-full min-h-0 w-full overflow-hidden outline-none',
          className,
        )}
      >
        <div inert={suspended} ref={setViewport} className="absolute inset-0">
          <MapCanvas
            cancelOngoingGestureRef={cancelOngoingGestureRef}
            state={state}
            view={view}
            onViewChange={setView}
            flushLiveViewRef={flushLiveViewRef}
            readOnly={readOnly}
            dispatch={dispatch}
            laserHeld={spaceHeld}
            modifiers={modifiers}
            layers={layers}
            emoji={emoji}
            hover={hover}
            onHover={changeHover}
            peers={peerCursors}
            laserColor={laserColor && display.color(laserColor)}
            onLaserChange={onLaserChange}
            laserTracker={laserTracker}
            peerLasers={shownLasers}
            rulerInsets={rulerInsets}
            viewportArea={area}
            onMoveCancelled={() => setMoveCancelledAt(Date.now())}
            onMeasured={fit}
            onFocusEditor={focusEditor}
            onFocusText={focusTextInput}
            selectionActions={selectionActions}
            layerShift={readOnly ? 'off' : layerShift}
            highlightCells={highlightCells}
            notes={notes}
            onLocateNote={handleLocateNote}
            onEditCellText={handleEditCellText}
            selectedNoteCell={selectedNoteCell}
            onSelectNoteCell={setSelectedNoteCell}
            twemojiBaseUrl={twemojiBaseUrl}
          />
        </div>
        <div
          inert={suspended}
          ref={setOverlay}
          className={clsx(
            'pointer-events-none absolute inset-0 flex flex-col gap-2 p-2',
            overlayClassName,
          )}
        >
          <div ref={setTopBar} className="flex flex-col gap-2">
            {!Viewer && banner != null && <div className="pointer-events-auto">{banner}</div>}
            {!toolbarAtBottom && tools}
            {panelMode === 'tabs' && (
              <PanelTabs
                state={state}
                dispatch={dispatch}
                tab={panelTab}
                onTabChange={changePanelTab}
                maxHeight={tabPanelMaxHeight}
                twemojiBaseUrl={twemojiBaseUrl}
                textInputRef={setTextInput}
                onColor={setColor}
                onToggleGmMode={handleToggleGmMode}
                onDone={focusEditor}
              />
            )}
          </div>
          <div className="flex min-h-0 flex-1 items-start">
            {panelMode === 'side-open' && (
              <div ref={setPanel} className="flex max-h-full min-h-0">
                <PropertiesPanel
                  state={state}
                  dispatch={dispatch}
                  twemojiBaseUrl={twemojiBaseUrl}
                  textInputRef={setTextInput}
                  onColor={setColor}
                  onToggleGmMode={handleToggleGmMode}
                  onDone={focusEditor}
                />
              </div>
            )}
          </div>
          <div ref={setBottomBar} className="flex flex-col gap-2">
            <div className="flex items-end justify-between gap-2">
              {moveCancelledAt != null ? (
                <span
                  role="status"
                  className="bg-state-warning-bg text-state-warning-text border-state-warning-border pointer-events-auto rounded-md border px-2 py-1 text-xs"
                >
                  {intl.formatMessage(uiMessages.moveCancelled)}
                </span>
              ) : isSmallScreen && notes.length > 0 ? (
                <NotesButton
                  count={notes.length}
                  compact={compactNotesButton}
                  onClick={() => {
                    setSelectedNoteCell(null);
                    changePanelTab(null);
                    setNotesSheetOpen(true);
                  }}
                />
              ) : isTouch ? (
                <span />
              ) : (
                <StatusHint
                  state={state}
                  layers={layers}
                  hover={hover}
                  modifiers={modifiers}
                  readOnly={readOnly}
                />
              )}
              <ZoomControls cellSize={view.cellSize} onZoom={zoomAtCenter} onFit={fit}>
                {effectiveGmMode && (
                  <ResizeMapMenu map={map} onResize={handleResize} onClose={focusEditor} />
                )}
                <ViewMenu
                  buttonRef={viewMenuButtonRef}
                  readOnly={readOnly}
                  layerShift={layerShift}
                  onLayerShiftChange={changeLayerShift}
                  onOpen3D={openViewer}
                  onClose={focusEditor}
                />
                <MapLogMenu
                  grid={map.grid}
                  log={map.log}
                  currentActorId={actor.id}
                  onClose={focusEditor}
                />
                <HelpButton isTouch={isTouch} readOnly={readOnly} onClose={focusEditor} />
              </ZoomControls>
            </div>
            {toolbarAtBottom && tools}
          </div>
        </div>
        {Viewer && (
          <div
            className={clsx(
              'bg-surface-canvas absolute inset-0 z-10 flex flex-col',
              overlayClassName,
            )}
          >
            {banner}
            <Viewer
              ref={viewerRef}
              map={map}
              layers={layers}
              gm={effectiveGmMode}
              emoji={emoji}
              twemojiBaseUrl={twemojiBaseUrl}
              laserTracker={laserTracker}
              peers={peerCursors}
              onHover={onHoverChange}
              mover={readOnly ? undefined : viewerMover}
              pose={viewerPose}
              focus={viewerFocus}
              onFocus={setViewerFocus}
              onExit={exitViewer}
              onFail={failViewer}
            />
          </div>
        )}
        {(viewer === 'loading' || viewer === 'failed') && (
          <Card
            className="absolute right-2 bottom-2 z-10 flex items-center gap-2 p-2 text-sm"
            role="status"
          >
            {viewer === 'loading'
              ? intl.formatMessage({ defaultMessage: 'Loading 3D…' })
              : intl.formatMessage({
                  defaultMessage: 'Could not open 3D. Check your connection and WebGL 2 support.',
                })}
            {viewer === 'failed' && (
              <Button small onClick={openViewer}>
                {intl.formatMessage({ defaultMessage: 'Retry' })}
              </Button>
            )}
            <Button small autoFocus onClick={exitViewer}>
              {intl.formatMessage(viewer === 'loading' ? uiMessages.cancel : uiMessages.close)}
            </Button>
          </Card>
        )}
        {notesSheetOpen && (
          <NotesSheet
            grid={map.grid}
            notes={notes}
            activeLayerId={readOnly ? null : layer}
            readOnly={readOnly}
            gmMode={effectiveGmMode}
            twemojiBaseUrl={twemojiBaseUrl}
            onSelect={selectNoteFromSheet}
            onEditCellText={handleEditCellText}
            onEditingChange={setNotesSheetEditing}
            onClose={closeNotesSheet}
          />
        )}
        <GmModeModal
          open={gmModalVisible}
          className={overlayClassName}
          onConfirm={() => {
            setGmModalOpen(false);
            enterGmMode();
            focusEditor();
          }}
          onCancel={() => {
            setGmModalOpen(false);
            focusEditor();
          }}
        />
      </div>
    </TooltipGroup>
  );
  return <MapDisplayContext value={display}>{editor}</MapDisplayContext>;
};
