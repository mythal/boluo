import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import Rulers from '@boluo/icons/Rulers';
import Icon from '@boluo/ui/Icon';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import clsx from 'clsx';
import {
  type Dispatch,
  type FC,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useIntl } from 'react-intl';
import { applyCommand } from '../command';
import { isHexGrid, line } from '../geometry';
import { hexWallGlyph } from '../hexWall';
import {
  type Color,
  type GridMap,
  type Layer,
  type LayerId,
  type Point,
  type Cell,
  type CellKey,
  cellEquals,
  cellKey,
  findLayer,
  getCell,
  getVisibleCell,
  isInside,
  isLayerViewable,
  isMaskedAbove,
  parseCellKey,
  topmostLayerAt,
  withoutMasks,
} from '../model';
import { type MoveResult, brushFootprint, moveSelection } from '../operations';
import {
  type Selection,
  type SelectionMode,
  combineSelection,
  emptySelection,
  rectSelection,
  selectSimilar,
} from '../selection';
import { isSymbol } from '../presets';
import { normalizeBadge, normalizeText } from '../text';
import { useMergeRefs } from '@floating-ui/react';
import { localPosition, prepareCanvas } from './canvas';
import { useEditorTooltip } from './Tooltip';
import { useLaserOverlay } from './useLaserOverlay';
import { useLayerShift } from './useLayerShift';
import { usePickPopOverlay } from './usePickPopOverlay';
import { type Layout, type Size, layoutFor, selectionInView } from './layout';
import { DEFAULT_LASER_COLOR, type LaserStroke, type PeerLaser, screenToMapPoint } from './laser';
import { uiMessages } from './messages';
import { type OverlayRulers, type PeerCursor, drawContent, drawOverlay } from './render';
import { type RulerAnchor, computeRulerAnchor, computeRulerLayout, isInsideRulers } from './rulers';
import {
  partitionStrokeCells,
  previewStroke,
  type CellStroke,
  type CellStrokeTrace,
  type Stroke,
  type WallStrokeTrace,
  startTrace,
  strokeCommand,
  traceStroke,
} from './stroke';
import {
  type LayerShiftMode,
  type EditorAction,
  type EditorState,
  type Modifiers,
  type SafeInsets,
  type Area,
  type View,
  effectivePaintTarget,
  effectiveSelectionMode,
  effectiveTool,
  textMode,
  visibleLayers,
  zoomView,
} from './state';
import { type TwemojiCache } from './twemoji';
import { extendHexWallPath, extendWallPath } from './wall';

const overlapsSelection = (selection: Selection, cells: readonly Point[]) =>
  cells.some((p) => selection.has(cellKey(p.x, p.y)));

const selectionForStroke = (selection: Selection, offscreen: boolean, cells: readonly Point[]) =>
  offscreen && cells.length > 0 && !overlapsSelection(selection, cells)
    ? emptySelection
    : selection;

const startStroke = (
  state: EditorState,
  tool: EditorState['tool'],
  mods: Modifiers,
): Stroke | null => {
  switch (tool) {
    case 'brush': {
      const target = effectivePaintTarget(state, mods);
      return {
        tool,
        patch: { [target]: state.colors[target] },
        brushShape: state.brushShape,
        brushSize: state.brushSize,
      };
    }
    case 'eraser':
      return { tool, brushShape: state.brushShape, brushSize: state.brushSize };
    case 'text': {
      if (textMode(state) === 'wall') {
        return {
          tool: 'wall',
          operation: state.wallOperation,
          style: state.wallStyle,
          fg: state.colors.fg,
        };
      }
      const text = normalizeText(state.text);
      const badge = normalizeBadge(state.badge);
      return { tool, text, fg: state.colors.fg, badge };
    }
    default:
      return null;
  }
};

interface CellStrokeGesture {
  readonly kind: 'stroke';
  readonly trace: CellStrokeTrace;
  readonly selection: Selection;
  readonly last: Point;
  readonly startedOutside: boolean;
  readonly enteredMap: boolean;
}

interface WallStrokeGesture {
  readonly kind: 'stroke';
  readonly trace: WallStrokeTrace;
}

interface GrabbedCell {
  readonly layer: LayerId;
  readonly key: CellKey;
  readonly cell: Cell | null;
}

interface MoveGesture extends Grab {
  readonly kind: 'move';
  readonly grabbed: readonly GrabbedCell[];
  readonly from: Point;
  readonly to: Point;
  readonly moved: boolean;
  readonly copy: boolean;
}

type Gesture =
  | CellStrokeGesture
  | WallStrokeGesture
  | MoveGesture
  | {
      readonly kind: 'rect';
      readonly from: Point;
      readonly mode: SelectionMode;
      readonly rect: Selection;
    }
  | { readonly kind: 'pan'; readonly start: Point; readonly view: View }
  | { readonly kind: 'pinch'; readonly distance: number; readonly mid: Point; readonly view: View };

interface Grab {
  readonly source: 'selection' | 'cell';
  readonly layers: readonly LayerId[];
  readonly allowMask: boolean;
  readonly switchLayer: LayerId | null;
  readonly selection: Selection;
}

const grabbableLayerAt = (
  layers: readonly Layer[],
  nonMaskLayers: readonly Layer[],
  point: Point,
  gmMode: boolean,
): Layer | null => {
  const top = topmostLayerAt(gmMode ? nonMaskLayers : layers, point.x, point.y);
  return top?.kind === 'mask' ? null : top;
};

const sameCell = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

const moveResult = (
  map: GridMap,
  { layers, selection, from, to, copy }: MoveGesture,
  gmMode: boolean,
): MoveResult => moveSelection(map, layers, selection, from, to, copy, gmMode);

const isEditableLayer = (
  map: GridMap,
  layerId: LayerId,
  gmMode: boolean,
  allowMask = true,
): boolean => {
  const layer = findLayer(map, layerId);
  return layer != null && isLayerViewable(layer, gmMode) && (allowMask || layer.kind !== 'mask');
};

const stillGrabbed = (
  map: GridMap,
  { layers, grabbed, allowMask }: MoveGesture,
  gmMode: boolean,
): boolean =>
  layers.every((layer) => isEditableLayer(map, layer, gmMode, allowMask)) &&
  grabbed.every(({ layer, key, cell }) => {
    const { x, y } = parseCellKey(key);
    return cellEquals(getCell(map, layer, x, y), cell);
  });

interface Props {
  state: EditorState;
  view: View;
  onViewChange: (view: View) => void;
  readOnly: boolean;
  dispatch: Dispatch<EditorAction>;
  laserHeld: boolean;
  modifiers: Modifiers;
  layers: readonly Layer[];
  emoji: TwemojiCache;
  hover: Point | null;
  onHover: (cell: Point | null) => void;
  peers: readonly PeerCursor[];
  laserColor: Color | undefined;
  onLaserChange: ((stroke: LaserStroke | null, immediate?: boolean) => void) | undefined;
  peerLasers: readonly PeerLaser[];
  rulerInsets: SafeInsets;
  viewportArea: Area | null;
  onMoveCancelled: () => void;
  onMeasured: () => void;
  onFocusEditor: () => void;
  onFocusText: () => void;
  selectionActions: ReactNode;
  layerShift: LayerShiftMode;
}

export const MapCanvas: FC<Props> = ({
  state,
  view,
  onViewChange,
  readOnly,
  dispatch,
  laserHeld,
  modifiers,
  layers,
  emoji,
  hover,
  onHover,
  peers,
  laserColor = DEFAULT_LASER_COLOR,
  onLaserChange,
  peerLasers,
  rulerInsets,
  viewportArea,
  onMoveCancelled,
  onMeasured,
  onFocusEditor,
  onFocusText,
  selectionActions,
  layerShift,
}) => {
  const intl = useIntl();
  const { map, selection } = state;
  const gmMode = !readOnly && state.gmMode;
  const { grid } = map;
  const tool = effectiveTool(state, readOnly);
  const activeTool = laserHeld ? 'laser' : tool;
  const { hiddenLayers } = state;
  const hoveredLayer = layers.find(({ id }) => id === state.hoveredLayer);
  const layout = layoutFor(map);
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const pickRef = useRef<HTMLCanvasElement>(null);
  const laserRef = useRef<HTMLCanvasElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const [size, setSize] = useState<Size | null>(null);
  const viewRef = useRef(view);
  const pendingViewRef = useRef<View | null>(null);
  const viewRafRef = useRef<number | null>(null);
  const cornerButtonRef = useRef<HTMLButtonElement | null>(null);
  const sizeRef = useRef(size);
  const pointerPositionRef = useRef<Point | null>(null);
  useLayoutEffect(() => {
    viewRef.current = pendingViewRef.current ?? view;
    sizeRef.current = size;
  }, [view, size]);
  const [gestureSnapshot, setGestureSnapshot] = useState<Gesture | null>(null);
  const gesture =
    (gestureSnapshot?.kind === 'move' &&
      (readOnly || !stillGrabbed(map, gestureSnapshot, gmMode))) ||
    (gestureSnapshot?.kind === 'stroke' &&
      (readOnly || !isEditableLayer(map, gestureSnapshot.trace.layer, gmMode)))
      ? null
      : gestureSnapshot;
  const emojiVersion = useSyncExternalStore(emoji.subscribe, emoji.getVersion);

  const updateGesture = (next: Gesture | null) => {
    // A pointer event can arrive before React renders the preceding update.
    gestureRef.current = next;
    setGestureSnapshot(next);
  };

  const notifyMeasured = useEffectEvent(() => onMeasured());
  useEffect(() => {
    const container = containerRef.current;
    if (container == null) return;
    let measuredOnce = false;
    const observer = new ResizeObserver(([entry]) => {
      if (entry == null) return;
      const measured = {
        width: Math.floor(entry.contentRect.width),
        height: Math.floor(entry.contentRect.height),
      };
      setSize(measured);
      if (!measuredOnce) {
        measuredOnce = true;
        notifyMeasured();
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const grabAt = (point: Point): Grab | null => {
    const key = cellKey(point.x, point.y);
    const nonMaskLayers = withoutMasks(layers);
    const nonMaskLayerIds = nonMaskLayers.map(({ id }) => id);
    if (selection.has(key)) {
      if (state.moveLayerMode === 'all') {
        return nonMaskLayerIds.length === 0
          ? null
          : {
              source: 'selection',
              layers: nonMaskLayerIds,
              allowMask: false,
              switchLayer: null,
              selection,
            };
      }
      return {
        source: 'selection',
        layers: [state.layer],
        allowMask: true,
        switchLayer: null,
        selection,
      };
    }
    if (!isInside(map, point.x, point.y)) return null;
    const grabbable = grabbableLayerAt(layers, nonMaskLayers, point, gmMode);
    switch (state.moveLayerMode) {
      case 'auto':
        return grabbable == null
          ? null
          : {
              source: 'cell',
              layers: [grabbable.id],
              allowMask: false,
              switchLayer: grabbable.id,
              selection: new Set([key]),
            };
      case 'current':
        return state.hiddenLayers.has(state.layer) ||
          isMaskedAbove(map.layers, state.layer, point.x, point.y, gmMode) ||
          getCell(map, state.layer, point.x, point.y) == null
          ? null
          : {
              source: 'cell',
              layers: [state.layer],
              allowMask: true,
              switchLayer: null,
              selection: new Set([key]),
            };
      case 'all':
        return grabbable == null
          ? null
          : {
              source: 'cell',
              layers: nonMaskLayerIds,
              allowMask: false,
              switchLayer: null,
              selection: new Set([key]),
            };
    }
  };
  const hoverGrabbable = activeTool === 'move' && hover != null && grabAt(hover) != null;
  const hoverInSelection = hover != null && selection.has(cellKey(hover.x, hover.y));
  const gestureActive = gesture != null;
  const selectionOffscreen = useMemo(
    () =>
      selection.size > 0 &&
      viewportArea != null &&
      viewportArea.width > 0 &&
      viewportArea.height > 0 &&
      !selectionInView(layout, view, selection, viewportArea),
    [layout, view, selection, viewportArea],
  );
  const [highlightedSelection, setHighlightedSelection] = useState<Selection | null>(null);
  const highlightSelection = !readOnly && highlightedSelection === selection;
  useEffect(() => {
    if (highlightedSelection == null || gestureActive) return;
    const timer = window.setTimeout(() => setHighlightedSelection(null), 4000);
    return () => window.clearTimeout(timer);
  }, [highlightedSelection, gestureActive]);

  const hoverCells = useMemo((): Point[] => {
    if (hover == null || gestureActive) return [];
    switch (activeTool) {
      case 'brush':
      case 'eraser':
        return brushFootprint(map, hover, state.brushSize, state.brushShape);
      case 'pan':
      case 'laser':
        return [];
      case 'move':
        return hoverGrabbable && !hoverInSelection ? [hover] : [];
      default:
        return [hover];
    }
  }, [
    hover,
    gestureActive,
    map,
    activeTool,
    state.brushSize,
    state.brushShape,
    hoverGrabbable,
    hoverInSelection,
  ]);

  const brushPreview = useMemo(() => {
    if (hover == null) return null;
    if (gesture != null && gesture.kind !== 'stroke') return null;
    const stroke = gesture?.trace.stroke ?? startStroke(state, activeTool, modifiers);
    if (!stroke || (stroke.tool === 'text' && !stroke.text && !stroke.badge)) return null;
    const layer = findLayer(map, gesture?.trace.layer ?? state.layer);
    if (!layer) return null;
    const wallTrace = gesture != null && 'path' in gesture.trace ? gesture.trace : null;
    const wallTip = wallTrace?.path.points.at(-1);
    const cells =
      gesture == null
        ? hoverCells
        : stroke.tool === 'wall'
          ? wallTip == null
            ? []
            : [wallTip]
          : stroke.tool === 'text'
            ? [hover]
            : brushFootprint(map, hover, stroke.brushSize, stroke.brushShape);
    const strokeSelection =
      gesture != null && 'selection' in gesture ? gesture.selection : wallTrace?.selection;
    const { allowed, blocked } = partitionStrokeCells(
      stroke,
      layer,
      strokeSelection ?? selectionForStroke(selection, selectionOffscreen, cells),
      cells,
      map.grid,
      map.layers,
      gmMode,
    );
    const blockedBrush = blocked.length
      ? { cells: blocked, pressed: gesture != null, multiCell: cells.length > 1 }
      : null;
    if (
      gesture != null ||
      stroke.tool === 'wall' ||
      stroke.tool === 'eraser' ||
      allowed.length === 0
    ) {
      return { blockedBrush, map };
    }
    return {
      blockedBrush,
      map: previewStroke(map, layers, stroke, layer.id, allowed, gmMode),
    };
  }, [
    hover,
    gesture,
    hoverCells,
    state,
    gmMode,
    activeTool,
    modifiers,
    map,
    selection,
    selectionOffscreen,
    layers,
  ]);
  const blockedBrush = brushPreview?.blockedBrush ?? null;
  const hoverMap = brushPreview?.map ?? map;

  const moveGesture = gesture?.kind === 'move' ? gesture : null;
  const move = useMemo(
    () => (moveGesture == null ? null : moveResult(map, moveGesture, gmMode)),
    [map, moveGesture, gmMode],
  );
  const trace = gesture?.kind === 'stroke' ? gesture.trace : null;
  const displayMap = useMemo(() => {
    const preview = trace != null ? strokeCommand(map, trace, gmMode) : (move?.command ?? null);
    return preview == null ? hoverMap : applyCommand(map, preview);
  }, [map, trace, move, hoverMap, gmMode]);
  const displayLayers = useMemo(
    () => (displayMap === map ? layers : visibleLayers(displayMap, hiddenLayers, gmMode)),
    [displayMap, map, hiddenLayers, layers, gmMode],
  );

  const editing =
    gesture?.kind === 'stroke' || (gesture?.kind === 'move' && gesture.layers.length === 1);
  const focus = hoveredLayer?.id ?? state.layer;
  const progressRef = useLayerShift(layerShift, state.layer, hoveredLayer != null || editing, draw);
  function draw(progress: number, activeView: View = viewRef.current) {
    const ctx = prepareCanvas(contentRef.current, size);
    if (ctx == null || size == null) return;
    drawContent(
      ctx,
      layout,
      displayMap,
      activeView,
      size.width,
      size.height,
      emoji,
      displayLayers,
      layerShift === 'off' && hoveredLayer != null
        ? { kind: 'dim', focus }
        : progress > 0
          ? { kind: 'shift', focus, progress }
          : { kind: 'normal' },
      gmMode,
    );
  }
  const repaint = useEffectEvent(draw);
  useLayoutEffect(() => {
    repaint(progressRef.current, view);
  }, [
    progressRef,
    layout,
    displayMap,
    view,
    size,
    emoji,
    emojiVersion,
    displayLayers,
    focus,
    layerShift,
    hoveredLayer,
    gmMode,
  ]);

  const activeLaserPeers = useMemo(
    () => new Set(peerLasers.filter(({ stroke }) => !stroke.done).map(({ id }) => id)),
    [peerLasers],
  );
  const visiblePeers = useMemo(
    () => peers.filter((peer) => isInside(map, peer.x, peer.y) && !activeLaserPeers.has(peer.id)),
    [peers, map, activeLaserPeers],
  );
  const axesLayout = useMemo(
    () =>
      state.coordinates === 'axes' && size != null
        ? computeRulerLayout(map, view, size.width, size.height, rulerInsets)
        : null,
    [state.coordinates, map, view, size, rulerInsets],
  );
  const hoverAnchor = useMemo(
    () =>
      state.coordinates === 'hover' && size != null
        ? computeRulerAnchor(map, view, size.width, size.height, rulerInsets)
        : null,
    [state.coordinates, map, view, size, rulerInsets],
  );
  const cornerAnchor = axesLayout ?? hoverAnchor;
  const overlayRulers = useMemo((): OverlayRulers | null => {
    switch (state.coordinates) {
      case 'axes':
        return axesLayout == null ? null : { kind: 'axes', layout: axesLayout, hover };
      case 'hover':
        return hover == null || hoverAnchor == null
          ? null
          : { kind: 'hover', anchor: hoverAnchor, hover };
    }
  }, [state.coordinates, axesLayout, hoverAnchor, hover]);
  const displayedSelection = move?.selection ?? selection;
  const selectionOutline = gesture?.kind === 'rect' ? gesture.rect : null;
  const wallStart =
    trace != null && 'path' in trace && trace.path.points.length === 1
      ? trace.path.points[0]
      : null;

  const pickOverlay = usePickPopOverlay({
    pickRef,
    layout,
    view,
    viewRef,
    size,
    sizeRef,
    grid,
    emoji,
    emojiVersion,
  });

  const laserOverlay = useLaserOverlay({
    laserRef,
    map,
    layout,
    view,
    viewRef,
    size,
    sizeRef,
    containerRef,
    axesLayout,
    visiblePeers,
    peerLasers,
    laserColor,
    onLaserChange,
    activeTool,
    laserHeld,
    laserMode: state.laserMode,
    laserConeAngle: state.laserConeAngle,
    gestureActive,
    gestureRef,
    pointerPositionRef,
  });

  useLayoutEffect(() => {
    const ctx = prepareCanvas(overlayRef.current, size);
    if (ctx == null || size == null) return;
    drawOverlay(ctx, layout, view, size.width, size.height, {
      selection: displayedSelection,
      highlightSelection,
      hover:
        wallStart != null && blockedBrush == null
          ? { anchor: wallStart, cells: [wallStart] }
          : hover && hoverCells.length
            ? { anchor: hover, cells: hoverCells }
            : null,
      blockedBrush,
      rect: selectionOutline,
      peers: visiblePeers,
      rulers: overlayRulers,
    });
  }, [
    layout,
    view,
    size,
    displayedSelection,
    highlightSelection,
    hover,
    hoverCells,
    wallStart,
    blockedBrush,
    selectionOutline,
    visiblePeers,
    overlayRulers,
  ]);

  useEffect(
    () => () => {
      if (viewRafRef.current != null) window.cancelAnimationFrame(viewRafRef.current);
    },
    [],
  );

  const drawLiveView = (nextView: View) => {
    viewRef.current = nextView;
    draw(progressRef.current, nextView);
    const overlayCtx = prepareCanvas(overlayRef.current, size);
    if (overlayCtx != null && size != null) {
      const liveAxes =
        state.coordinates === 'axes'
          ? computeRulerLayout(map, nextView, size.width, size.height, rulerInsets)
          : null;
      const liveHoverAnchor =
        state.coordinates === 'hover'
          ? computeRulerAnchor(map, nextView, size.width, size.height, rulerInsets)
          : null;
      const liveRulers: OverlayRulers | null =
        state.coordinates === 'axes'
          ? liveAxes == null
            ? null
            : { kind: 'axes', layout: liveAxes, hover }
          : hover == null || liveHoverAnchor == null
            ? null
            : { kind: 'hover', anchor: liveHoverAnchor, hover };
      drawOverlay(overlayCtx, layout, nextView, size.width, size.height, {
        selection: displayedSelection,
        highlightSelection,
        hover: null,
        blockedBrush: null,
        rect: null,
        peers: visiblePeers,
        rulers: liveRulers,
      });
      pickOverlay.drawPickFrame(performance.now());
      const liveCorner = liveAxes ?? liveHoverAnchor;
      const cornerButton = cornerButtonRef.current;
      if (liveCorner != null && cornerButton != null) {
        const inset = state.coordinates === 'axes' ? 1 : 0;
        cornerButton.style.left = `${Math.round(liveCorner.rowX) - liveCorner.clipLeft + inset}px`;
        cornerButton.style.top = `${Math.round(liveCorner.colY) - liveCorner.clipTop + inset}px`;
      }
    }
    if (laserOverlay.drawLaserFrame(Date.now())) {
      laserOverlay.startLaserLoop();
    }
  };

  const flushView = () => {
    if (viewRafRef.current != null) {
      window.cancelAnimationFrame(viewRafRef.current);
      viewRafRef.current = null;
    }
    const pending = pendingViewRef.current;
    if (pending == null) return;
    pendingViewRef.current = null;
    viewRef.current = pending;
    onViewChange(pending);
  };

  const scheduleView = (next: View, direct = false) => {
    pendingViewRef.current = next;
    if (viewRafRef.current != null) return;
    viewRafRef.current = window.requestAnimationFrame(() => {
      viewRafRef.current = null;
      const pending = pendingViewRef.current;
      if (pending == null) return;
      if (direct) {
        drawLiveView(pending);
      } else {
        pendingViewRef.current = null;
        viewRef.current = pending;
        onViewChange(pending);
      }
    });
  };

  const actionsAnchor = useMemo(
    () =>
      !gestureActive && (highlightSelection || activeTool === 'select' || activeTool === 'move')
        ? selectionRect(layout, view, selection)
        : null,
    [gestureActive, highlightSelection, activeTool, layout, view, selection],
  );
  const { refs, floatingStyles } = useFloating({
    placement: 'top',
    middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const { setFloating } = useFloatingSetters(refs);
  useLayoutEffect(() => {
    if (actionsAnchor == null) return;
    refs.setPositionReference({
      getBoundingClientRect: () => {
        const container = containerRef.current?.getBoundingClientRect();
        return new DOMRect(
          actionsAnchor.x + (container?.left ?? 0),
          actionsAnchor.y + (container?.top ?? 0),
          actionsAnchor.width,
          actionsAnchor.height,
        );
      },
    });
  }, [refs, actionsAnchor]);

  const onWheel = useEffectEvent((event: WheelEvent) => {
    event.preventDefault();
    const { x, y } = localPosition(event, containerRef.current);
    const base = pendingViewRef.current ?? viewRef.current;
    if (event.ctrlKey || event.metaKey) {
      scheduleView(zoomView(base, Math.exp(-event.deltaY * 0.002), x, y));
    } else {
      const dx = event.shiftKey ? event.deltaY : event.deltaX;
      const dy = event.shiftKey ? 0 : event.deltaY;
      scheduleView({ ...base, x: base.x - dx, y: base.y - dy });
    }
  });
  // React registers wheel listeners as passive, which cannot prevent page scrolling.
  useEffect(() => {
    const container = containerRef.current;
    if (container == null) return;
    const listener = (event: WheelEvent) => onWheel(event);
    container.addEventListener('wheel', listener, { passive: false });
    return () => container.removeEventListener('wheel', listener);
  }, []);

  const [overRuler, setOverRuler] = useState(false);
  const cellAtPointer = (position: Point): Point | null =>
    isInsideRulers(axesLayout, position.x, position.y)
      ? null
      : layout.cellAt(view, position.x, position.y);
  const hoverAt = (position: Point | null) => {
    pointerPositionRef.current = position;
    const point = position == null ? null : cellAtPointer(position);
    setOverRuler(position != null && point == null);
    const cell = point != null && isInside(map, point.x, point.y) ? point : null;
    if (hover?.x !== cell?.x || hover?.y !== cell?.y) onHover(cell);
    laserOverlay.syncLaserPreview(position);
  };
  const isPanningOrPinching = () => {
    const kind = gestureRef.current?.kind;
    return kind === 'pan' || kind === 'pinch';
  };
  const rehover = useEffectEvent(() => {
    if (!isPanningOrPinching()) hoverAt(pointerPositionRef.current);
  });
  useEffect(() => rehover(), [view, axesLayout, gesture]);

  const strokeCells = (stroke: CellStroke, points: readonly Point[]) =>
    stroke.tool === 'text'
      ? points.filter((p) => isInside(map, p.x, p.y))
      : points.flatMap((center) =>
          brushFootprint(map, center, stroke.brushSize, stroke.brushShape),
        );

  const extendStroke = (gesture: CellStrokeGesture, cells: readonly Point[], last: Point) => {
    const { trace, selection } = gesture;
    if (readOnly || !isEditableLayer(map, trace.layer, gmMode)) {
      updateGesture(null);
      return;
    }
    const allowed = cells.filter(
      (p) =>
        (selection.size === 0 || selection.has(cellKey(p.x, p.y))) &&
        !isMaskedAbove(map.layers, trace.layer, p.x, p.y, gmMode),
    );
    if (cells.length > 0 && hiddenLayers.has(trace.layer)) {
      dispatch({ type: 'toggleLayerVisibility', layer: trace.layer });
    }
    if (highlightSelection && allowed.length > 0) setHighlightedSelection(null);
    updateGesture({
      ...gesture,
      last,
      enteredMap: gesture.enteredMap || cells.length > 0,
      trace: traceStroke(map, trace, allowed),
    });
  };

  const wallPathAt = (trace: WallStrokeTrace, position: Point, previous: Point, shift: boolean) => {
    const overRuler = isInsideRulers(axesLayout, position.x, position.y);
    if (isHexGrid(map.grid)) {
      return extendHexWallPath(map, layout, view, trace.path, overRuler ? null : position, shift);
    }
    return extendWallPath(
      map,
      trace.path,
      screenToMapPoint(view, previous),
      overRuler ? null : screenToMapPoint(view, position),
      shift,
    );
  };

  const startMove = (from: Point, grab: Grab, copy: boolean) => {
    const grabbed: GrabbedCell[] = [];
    for (const layer of grab.layers) {
      for (const key of grab.selection) {
        const { x, y } = parseCellKey(key);
        grabbed.push({ layer, key, cell: getCell(map, layer, x, y) });
      }
    }
    updateGesture({ kind: 'move', grabbed, from, to: from, moved: false, copy, ...grab });
  };

  const cancelStaleGesture = useEffectEvent(() => {
    const current = gestureRef.current;
    if (current?.kind === 'move' && (readOnly || !stillGrabbed(map, current, gmMode))) {
      updateGesture(null);
      if (!readOnly) onMoveCancelled();
    } else if (
      current?.kind === 'stroke' &&
      (readOnly || !isEditableLayer(map, current.trace.layer, gmMode))
    ) {
      updateGesture(null);
    }
  });
  useEffect(() => cancelStaleGesture(), [map, gmMode, readOnly]);

  const startPinch = () => {
    const [a, b] = [...pointersRef.current.values()];
    if (a == null || b == null) return;
    updateGesture({
      kind: 'pinch',
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: midpoint(a, b),
      view: pendingViewRef.current ?? view,
    });
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    onFocusEditor();
    const position = localPosition(event, containerRef.current);
    pointersRef.current.set(event.pointerId, position);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (isPanningOrPinching()) {
      pointerPositionRef.current = position;
    } else {
      hoverAt(position);
    }
    if (pointersRef.current.size === 2) {
      laserOverlay.finishDraftLaser(null);
      startPinch();
      return;
    }
    if (pointersRef.current.size > 2) return;
    if (event.button === 1 || event.button === 2 || (event.button === 0 && activeTool === 'pan')) {
      updateGesture({ kind: 'pan', start: position, view: pendingViewRef.current ?? view });
      return;
    }
    if (event.button !== 0) return;
    if (activeTool === 'laser') {
      laserOverlay.startDraftLaser(event.pointerId, position);
      return;
    }
    const point = cellAtPointer(position);
    if (point == null) return;
    const mods = eventModifiers(event);
    const stroke = startStroke(state, activeTool, mods);
    if (stroke != null) {
      const cells =
        stroke.tool === 'wall'
          ? isInside(map, point.x, point.y)
            ? [point]
            : []
          : strokeCells(stroke, [point]);
      const outside = !isInside(map, point.x, point.y) && cells.length === 0;
      if (
        outside &&
        (stroke.tool === 'wall' ||
          (stroke.tool === 'text' && stroke.text === '' && stroke.badge === ''))
      ) {
        if (selection.size > 0) dispatch({ type: 'setSelection', selection: emptySelection });
        return;
      }
      if (stroke.tool === 'text' && stroke.text === '' && stroke.badge === '') {
        // Keep native pointer focus from overriding the text input focus.
        event.preventDefault();
        onFocusText();
        return;
      }
      if (!outside && hiddenLayers.has(state.layer)) {
        dispatch({ type: 'setLayer', layer: state.layer });
      }
      const strokeSelection = selectionForStroke(selection, selectionOffscreen, cells);
      if (strokeSelection !== selection) {
        dispatch({ type: 'setSelection', selection: strokeSelection });
      } else if (selection.size > 0 && cells.length > 0 && !overlapsSelection(selection, cells)) {
        setHighlightedSelection(selection);
      }
      if (stroke.tool === 'wall') {
        updateGesture({
          kind: 'stroke',
          trace: {
            stroke,
            layer: state.layer,
            path: { points: [point], axis: null },
            selection: strokeSelection,
          },
        });
        return;
      }
      const gesture: CellStrokeGesture = {
        kind: 'stroke',
        trace: startTrace(stroke, state.layer),
        selection: strokeSelection,
        last: point,
        startedOutside: outside,
        enteredMap: !outside,
      };
      extendStroke(gesture, cells, point);
      return;
    }
    switch (tool) {
      case 'select': {
        const mode = effectiveSelectionMode(state, mods);
        const movable = mods.ctrl ? !mods.shift && !mods.alt : mode === 'replace';
        if (movable && selection.has(cellKey(point.x, point.y))) {
          startMove(
            point,
            {
              source: 'selection',
              layers: [state.layer],
              allowMask: true,
              switchLayer: null,
              selection,
            },
            mods.ctrl,
          );
        } else {
          updateGesture({
            kind: 'rect',
            from: point,
            mode,
            rect: rectSelection(map, point, point),
          });
        }
        return;
      }
      case 'move': {
        const grab = grabAt(point);
        if (grab == null) {
          if (selection.size > 0) dispatch({ type: 'setSelection', selection: emptySelection });
          return;
        }
        if (grab.switchLayer != null && grab.switchLayer !== state.layer) {
          dispatch({ type: 'setLayer', layer: grab.switchLayer });
        }
        startMove(point, grab, mods.ctrl);
        return;
      }
      case 'picker': {
        const cell = gmMode
          ? (getVisibleCell(withoutMasks(layers), point.x, point.y) ??
            getVisibleCell(layers, point.x, point.y))
          : getVisibleCell(layers, point.x, point.y, { stopAtMask: true });
        if (cell == null) return;
        pickOverlay.triggerPickPop(point, cell);
        const pickedWall = hexWallGlyph(map.grid, cell.text);
        if (pickedWall != null) {
          dispatch({ type: 'setWallStyle', style: pickedWall.style });
          dispatch({ type: 'setBadge', badge: cell.badge });
        } else if (cell.text !== '' || cell.badge !== '') {
          dispatch({ type: 'setText', text: cell.text });
          dispatch({ type: 'setBadge', badge: cell.badge });
        }
        if (cell.fg != null) dispatch({ type: 'setColor', target: 'fg', color: cell.fg });
        if (cell.bg != null) dispatch({ type: 'setColor', target: 'bg', color: cell.bg });
        return;
      }
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const position = localPosition(event, containerRef.current);
    const previous = pointersRef.current.get(event.pointerId);
    if (previous != null) {
      pointersRef.current.set(event.pointerId, position);
    }
    if (isPanningOrPinching()) {
      pointerPositionRef.current = position;
    } else {
      hoverAt(position);
    }
    if (laserOverlay.moveDraftLaser(event, position)) return;
    const gesture = gestureRef.current;
    switch (gesture?.kind) {
      case 'pinch': {
        const [a, b] = [...pointersRef.current.values()];
        if (a == null || b == null) return;
        const mid = midpoint(a, b);
        const scale = Math.hypot(a.x - b.x, a.y - b.y) / gesture.distance;
        const zoomed = zoomView(gesture.view, scale, gesture.mid.x, gesture.mid.y);
        scheduleView(
          {
            ...zoomed,
            x: zoomed.x + mid.x - gesture.mid.x,
            y: zoomed.y + mid.y - gesture.mid.y,
          },
          true,
        );
        return;
      }
      case 'pan':
        scheduleView(
          {
            ...gesture.view,
            x: gesture.view.x + position.x - gesture.start.x,
            y: gesture.view.y + position.y - gesture.start.y,
          },
          true,
        );
        return;
      case 'stroke': {
        if (!('last' in gesture)) {
          const { trace } = gesture;
          if (previous == null) return;
          const path = wallPathAt(trace, position, previous, event.shiftKey);
          if (path !== trace.path) {
            updateGesture({ ...gesture, trace: { ...trace, path } });
            const tip = path.points.at(-1);
            if (highlightSelection && tip != null && trace.selection.has(cellKey(tip.x, tip.y))) {
              setHighlightedSelection(null);
            }
          }
          return;
        }
        const point = cellAtPointer(position);
        if (point == null || sameCell(point, gesture.last)) return;
        // The text brush places only where the pointer goes; other brushes fill the gaps.
        const points =
          gesture.trace.stroke.tool === 'text'
            ? [point]
            : line(map.grid, gesture.last, point).slice(1);
        extendStroke(gesture, strokeCells(gesture.trace.stroke, points), point);
        return;
      }
      case 'rect': {
        const point = cellAtPointer(position);
        if (point == null) return;
        updateGesture({ ...gesture, rect: rectSelection(map, gesture.from, point) });
        return;
      }
      case 'move': {
        const point = cellAtPointer(position);
        if (point != null && !sameCell(point, gesture.to)) {
          updateGesture({
            ...gesture,
            to: point,
            moved: gesture.moved || !sameCell(point, gesture.from),
          });
        }
        return;
      }
    }
  };

  const finishGesture = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const previous = pointersRef.current.get(event.pointerId);
    if (previous == null) return;
    pointersRef.current.delete(event.pointerId);
    if (
      laserOverlay.finishDraftLaserForPointer(
        event.pointerId,
        cancelled ? null : localPosition(event, containerRef.current),
      )
    ) {
      if (event.pointerType === 'touch') hoverAt(null);
      return;
    }
    const gesture = gestureRef.current;
    if (gesture == null) return;
    if (gesture.kind === 'pinch') {
      if (pointersRef.current.size === 0) {
        flushView();
        updateGesture(null);
      }
      return;
    }
    if (gesture.kind === 'pan') flushView();
    updateGesture(null);
    if (cancelled) return;
    const position = localPosition(event, containerRef.current);
    const point = cellAtPointer(position);
    switch (gesture.kind) {
      case 'stroke': {
        let { trace } = gesture;
        if ('startedOutside' in gesture && gesture.startedOutside && !gesture.enteredMap) {
          if (selection.size > 0) dispatch({ type: 'setSelection', selection: emptySelection });
          return;
        }
        if ('path' in trace && !sameCell(position, previous)) {
          trace = { ...trace, path: wallPathAt(trace, position, previous, event.shiftKey) };
        }
        const { stroke } = trace;
        const symbols =
          stroke.tool === 'text'
            ? [
                isSymbol(stroke.badge, 'badge') ? stroke.badge : '',
                isSymbol(stroke.text) ? stroke.text : '',
              ].filter((symbol) => symbol !== '')
            : [];
        dispatch({ type: 'edit', edit: { type: 'commitStroke', trace, symbols } });
        return;
      }
      case 'rect': {
        const next = point == null ? gesture.rect : rectSelection(map, gesture.from, point);
        dispatch({
          type: 'setSelection',
          selection: combineSelection(selection, next, gesture.mode),
        });
        return;
      }
      case 'move': {
        if (readOnly || !stillGrabbed(map, gesture, gmMode)) {
          if (!readOnly) onMoveCancelled();
          return;
        }
        const destination = point ?? gesture.to;
        const result = moveResult(map, { ...gesture, to: destination }, gmMode);
        const atOrigin = sameCell(destination, gesture.from);
        const nextSelection =
          gesture.source === 'selection' && !gesture.moved && atOrigin && tool === 'select'
            ? selection.size === 1 && selection.has(cellKey(destination.x, destination.y))
              ? emptySelection
              : new Set([cellKey(destination.x, destination.y)])
            : gesture.source === 'selection' || atOrigin
              ? result.selection
              : selection.size > 0
                ? emptySelection
                : undefined;
        dispatch({
          type: 'edit',
          edit: {
            type: 'execute',
            revision: state.mapRevision,
            command: result.command,
            selection: nextSelection,
          },
        });
        return;
      }
    }
  };

  const handleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (activeTool !== 'select' || event.detail < 2) return;
    const point = cellAtPointer(localPosition(event, containerRef.current));
    if (point == null) return;
    const similar = selectSimilar(map, state.layer, point, event.detail === 2, gmMode);
    const mode = effectiveSelectionMode(state, eventModifiers(event));
    dispatch({
      type: 'setSelection',
      selection: mode === 'replace' ? similar : combineSelection(selection, similar, mode),
    });
  };

  const cursor = (() => {
    if (gesture?.kind === 'move') return gesture.copy ? 'cursor-copy' : 'cursor-grabbing';
    if (gesture?.kind === 'pan') return 'cursor-grabbing';
    if (activeTool === 'pan') return 'cursor-grab';
    if (overRuler) return 'cursor-default';
    if (activeTool === 'move') {
      return hoverGrabbable ? (modifiers.ctrl ? 'cursor-copy' : 'cursor-grab') : 'cursor-default';
    }
    if (activeTool === 'select' && hoverInSelection) {
      const mode = effectiveSelectionMode(state, modifiers);
      const movable = modifiers.ctrl ? !modifiers.shift && !modifiers.alt : mode === 'replace';
      if (movable) return modifiers.ctrl ? 'cursor-copy' : 'cursor-grab';
    }
    return 'cursor-crosshair';
  })();

  const axesShown = state.coordinates === 'axes';
  const coordinatesLabel = intl.formatMessage(
    axesShown ? uiMessages.hideCoordinates : uiMessages.showCoordinates,
  );

  return (
    <div
      ref={containerRef}
      className={clsx('relative h-full w-full touch-none overflow-hidden outline-none', cursor)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => finishGesture(event, false)}
      onPointerCancel={(event) => finishGesture(event, true)}
      onLostPointerCapture={(event) => finishGesture(event, true)}
      onPointerLeave={() => hoverAt(null)}
      // Middle-button drag pans the map, so Firefox must not start autoscrolling an ancestor.
      onMouseDown={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onClick={handleClick}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={contentRef} className="pointer-events-none absolute inset-0" />
      <canvas ref={overlayRef} className="pointer-events-none absolute inset-0" />
      <canvas ref={pickRef} className="pointer-events-none absolute inset-0" />
      <canvas ref={laserRef} className="pointer-events-none absolute inset-0" />
      {cornerAnchor != null && (
        <RulerCornerButton
          buttonRef={cornerButtonRef}
          anchor={cornerAnchor}
          axesShown={axesShown}
          label={coordinatesLabel}
          interactive={!laserHeld && !gestureActive}
          onHoverClear={() => hoverAt(null)}
          onToggle={() => dispatch({ type: 'setCoordinates', mode: axesShown ? 'hover' : 'axes' })}
          onFocusEditor={onFocusEditor}
        />
      )}
      {actionsAnchor != null && (
        <div
          ref={setFloating}
          style={floatingStyles}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerMove={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          {selectionActions}
        </div>
      )}
    </div>
  );
};

interface RulerCornerButtonProps {
  readonly buttonRef: Ref<HTMLButtonElement>;
  readonly anchor: RulerAnchor;
  readonly axesShown: boolean;
  readonly label: string;
  readonly interactive: boolean;
  readonly onHoverClear: () => void;
  readonly onToggle: () => void;
  readonly onFocusEditor: () => void;
}

const RulerCornerButton: FC<RulerCornerButtonProps> = ({
  buttonRef,
  anchor,
  axesShown,
  label,
  interactive,
  onHoverClear,
  onToggle,
  onFocusEditor,
}) => {
  const inset = axesShown ? 1 : 0;
  const { setReference, getReferenceProps, tooltip } = useEditorTooltip({
    label,
    placement: 'bottom-start',
    disabled: !interactive,
  });
  const mergedRef = useMergeRefs([buttonRef, setReference]);
  return (
    <div
      className="pointer-events-none absolute overflow-hidden"
      style={{ left: anchor.clipLeft, top: anchor.clipTop, right: 0, bottom: 0 }}
    >
      <button
        ref={mergedRef}
        type="button"
        aria-label={label}
        aria-pressed={axesShown}
        className={clsx(
          'absolute flex cursor-pointer items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] focus-visible:ring-inset',
          interactive ? 'pointer-events-auto' : 'pointer-events-none',
          axesShown
            ? 'bg-transparent text-[#1d4ed8] hover:bg-[#dbeafe]/75 active:bg-[#bfdbfe]/85'
            : 'rounded-[4px] border border-[#d1d5db] bg-[#f3f4f6]/90 text-[#6b7280] shadow-xs hover:border-[#93c5fd] hover:bg-[#eff6ff] hover:text-[#1d4ed8] active:bg-[#dbeafe]',
        )}
        style={{
          left: Math.round(anchor.rowX) - anchor.clipLeft + inset,
          top: Math.round(anchor.colY) - anchor.clipTop + inset,
          width: anchor.headerWidth - inset * 2,
          height: anchor.headerHeight - inset * 2,
        }}
        {...getReferenceProps({
          onPointerEnter: onHoverClear,
          onPointerDown: (event) => {
            if (event.button === 0 || event.button === 2) event.stopPropagation();
          },
          onPointerMove: (event) => event.stopPropagation(),
          onPointerUp: (event) => event.stopPropagation(),
          onClick: (event) => {
            event.stopPropagation();
            onToggle();
            if (event.detail > 0) onFocusEditor();
          },
        })}
      >
        <Icon icon={Rulers} noStrut className="h-4 w-4" />
      </button>
      {tooltip}
    </div>
  );
};

const eventModifiers = (event: ReactMouseEvent): Modifiers => ({
  shift: event.shiftKey,
  alt: event.altKey,
  ctrl: event.ctrlKey || event.metaKey,
});

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

const selectionRect = (layout: Layout, view: View, selection: Selection) => {
  if (selection.size === 0) return null;
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const key of selection) {
    for (const corner of layout.corners(view, parseCellKey(key))) {
      left = Math.min(left, corner.x);
      right = Math.max(right, corner.x);
      top = Math.min(top, corner.y);
      bottom = Math.max(bottom, corner.y);
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
};
