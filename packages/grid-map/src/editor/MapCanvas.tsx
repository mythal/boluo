import { useMapDisplay } from './display';
import { autoUpdate, flip, offset, shift, useFloating, useMergeRefs } from '@floating-ui/react';
import Rulers from '@boluo/icons/Rulers';
import Icon from '@boluo/ui/Icon';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import { useIsTouch } from '@boluo/ui/hooks/useIsTouch';
import clsx from 'clsx';
import {
  type Dispatch,
  type FC,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type Ref,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useIntl } from 'react-intl';
import { type CellChange } from '../command';
import { ContentRenderer } from './content';
import { type Facing, snapFacing } from '../facing';
import { isHexGrid, line, samePoint } from '../geometry';
import { hexWallGlyph } from '../hexWall';
import {
  type Cell,
  type CellKey,
  type Color,
  type GridMap,
  type Layer,
  type LayerId,
  type Point,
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
import { type MapNote } from '../notes';
import {
  type FacingTarget,
  type MoveResult,
  brushFootprint,
  moveSelection,
  updateCellsFacing,
} from '../operations';
import { isSymbol } from '../presets';
import {
  type Selection,
  type SelectionMode,
  combineSelection,
  emptySelection,
  rectSelection,
  selectSimilar,
} from '../selection';
import { isWallText, normalizeBadge, normalizeText, splitCellText } from '../text';
import { canvasEventShield, localPosition, prepareCanvas } from './canvas';
import { type LaserStroke, type LaserTracker, type PeerLaser, screenToMapPoint } from './laser';
import {
  type Layout,
  type Pixel,
  type Size,
  boundsOfPoints,
  cssTranslate,
  layoutFor,
  selectionInView,
} from './layout';
import { useLayerEntrance } from './layerEntrance';
import { layerIconComponent } from './layerIcons';
import { LiftedMarginNotes, MarginNoteEditor, MarginNotes } from './MarginNotes';
import { formatLayerName, uiMessages } from './messages';
import { BottomNoteCard } from './NoteCard';
import { pointerBadgePosition } from './pointerBadge';
import {
  type ContentScene,
  type PendingErasure,
  type LayerPresentation,
  type OverlayRulers,
  type PeerCursor,
  drawOverlay,
  offsetToLowestLayer,
} from './render';
import { type RulerAnchor, computeRulerAnchor, computeRulerLayout, isInsideRulers } from './rulers';
import {
  type Area,
  type EditorAction,
  type EditorState,
  type LayerShiftMode,
  type Modifiers,
  type SafeInsets,
  type View,
  effectivePaintTarget,
  effectiveSelectionMode,
  effectiveTool,
  textMode,
  zoomView,
} from './state';
import {
  type CellStroke,
  type CellStrokeTrace,
  type Stroke,
  type WallStrokeTrace,
  partitionStrokeCells,
  hasUntouchedContent,
  hoverChanges,
  isCellStrokeTool,
  startTrace,
  strokeCommand,
  traceStroke,
} from './stroke';
import { useEditorTooltip } from './Tooltip';
import { type TwemojiCache } from './twemoji';
import { useLaserOverlay } from './useLaserOverlay';
import { levelsAround } from './layerLift';
import { useLayerShift, useLayerSpotlight } from './useLayerShift';
import { useMapNotesOverlay } from './useMapNotesOverlay';
import { usePickPopOverlay } from './usePickPopOverlay';
import { extendHexWallPath, extendWallPath } from './wall';

const NO_CHANGES: readonly CellChange[] = [];
const WHEEL_FLUSH_MS = 80;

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
  readonly lastStepReachedNewContent: boolean;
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

interface FacingPreview {
  readonly facing: Facing | null;
}

interface FacingGesture {
  readonly kind: 'facing';
  readonly layers: readonly LayerId[];
  readonly targets: readonly FacingTarget[];
  readonly grabbed: readonly GrabbedCell[];
  readonly anchorCell: Point;
  readonly startPixel: Pixel;
  readonly preview: FacingPreview | null;
}

type Gesture =
  | CellStrokeGesture
  | WallStrokeGesture
  | MoveGesture
  | FacingGesture
  | {
      readonly kind: 'rect';
      readonly from: Point;
      readonly mode: SelectionMode;
      readonly rect: Selection;
    }
  | { readonly kind: 'pan'; readonly start: Point; readonly view: View }
  | { readonly kind: 'pinch'; readonly distance: number; readonly mid: Point; readonly view: View };

const soleLayer = (layers: readonly LayerId[]): LayerId | null =>
  layers.length === 1 ? layers[0]! : null;

const soleEditedLayerId = (gesture: Gesture | null): LayerId | null => {
  switch (gesture?.kind) {
    case 'stroke':
      return gesture.trace.layer;
    case 'move':
    case 'facing':
      return soleLayer(gesture.layers);
    default:
      return null;
  }
};

interface FacingGrab {
  readonly layers: readonly LayerId[];
  readonly targets: readonly FacingTarget[];
  readonly switchLayer: LayerId | null;
}

const canSetCellFacing = (cell: Cell | null, allowBgOnly: boolean): boolean =>
  cell != null && !isWallText(cell.text) && (allowBgOnly || cell.text !== '' || cell.badge !== '');

const FACING_DEADZONE_MAX_PX = 10;
const FACING_DRAG_SLOP_PX = 4;
const facingDeadzone = (cellSize: number) => Math.min(FACING_DEADZONE_MAX_PX, cellSize * 0.28);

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
  { layers, grabbed, allowMask }: Pick<MoveGesture, 'layers' | 'grabbed' | 'allowMask'>,
  gmMode: boolean,
): boolean =>
  layers.every((layer) => isEditableLayer(map, layer, gmMode, allowMask)) &&
  grabbed.every(({ layer, key, cell }) => {
    const { x, y } = parseCellKey(key);
    return cellEquals(getCell(map, layer, x, y), cell);
  });

const stillFacingGrabbed = (map: GridMap, gesture: FacingGesture, gmMode: boolean): boolean =>
  stillGrabbed(map, { ...gesture, allowMask: false }, gmMode);

const computeRulers = (
  coordinates: EditorState['coordinates'],
  map: GridMap,
  activeView: View,
  size: Size | null,
  rulerInsets: SafeInsets,
) => {
  const axesLayout =
    coordinates === 'axes' && size != null
      ? computeRulerLayout(map, activeView, size.width, size.height, rulerInsets)
      : null;
  const hoverAnchor =
    coordinates === 'hover' && size != null
      ? computeRulerAnchor(map, activeView, size.width, size.height, rulerInsets)
      : null;
  return { axesLayout, hoverAnchor };
};

const overlayRulersFor = (
  { axesLayout, hoverAnchor }: ReturnType<typeof computeRulers>,
  hover: Point | null,
): OverlayRulers | null => {
  if (axesLayout != null) return { kind: 'axes', layout: axesLayout, hover };
  if (hoverAnchor != null && hover != null) return { kind: 'hover', anchor: hoverAnchor, hover };
  return null;
};

/** Between the selection's action bar and the selection or the edges of the free canvas area. */
const ACTIONS_GAP = 8;

interface Props {
  cancelOngoingGestureRef: RefObject<(() => void) | null>;
  state: EditorState;
  view: View;
  onViewChange: (view: View) => void;
  flushLiveViewRef?: RefObject<(() => View | null) | null>;
  readOnly: boolean;
  dispatch: Dispatch<EditorAction>;
  laserHeld: boolean;
  modifiers: Modifiers;
  layers: readonly Layer[];
  emoji: TwemojiCache;
  hover: Point | null;
  onHover: (cell: Point | null) => void;
  /** The cursors to show. */
  peers: readonly PeerCursor[];
  laserColor: Color | undefined;
  onLaserChange: ((stroke: LaserStroke | null, immediate?: boolean) => void) | undefined;
  laserTracker: LaserTracker;
  peerLasers: readonly PeerLaser[];
  rulerInsets: SafeInsets;
  viewportArea: Area | null;
  onMoveCancelled: () => void;
  onMeasured: () => void;
  onFocusEditor: () => void;
  onFocusText: () => void;
  selectionActions: ReactNode;
  layerShift: LayerShiftMode;
  highlightCells?: readonly Point[];
  notes: readonly MapNote[];
  onLocateNote: (note: MapNote) => void;
  onEditCellText: (layerId: LayerId, text: string, points: readonly Point[]) => void;
  selectedNoteCell: Point | null;
  onSelectNoteCell: (point: Point | null) => void;
  twemojiBaseUrl?: string;
}

export const MapCanvas: FC<Props> = ({
  cancelOngoingGestureRef,
  state,
  view,
  onViewChange,
  flushLiveViewRef,
  readOnly,
  dispatch,
  laserHeld,
  modifiers,
  layers,
  emoji,
  hover,
  onHover,
  peers,
  laserColor,
  onLaserChange,
  laserTracker,
  peerLasers,
  rulerInsets,
  viewportArea,
  onMoveCancelled,
  onMeasured,
  onFocusEditor,
  onFocusText,
  selectionActions,
  layerShift,
  highlightCells,
  notes,
  onLocateNote,
  onEditCellText,
  selectedNoteCell,
  onSelectNoteCell,
  twemojiBaseUrl,
}) => {
  const intl = useIntl();
  const isTouch = useIsTouch();
  const { map, selection } = state;
  const gmMode = !readOnly && state.gmMode;
  const { grid } = map;
  const tool = effectiveTool(state, readOnly);
  const activeTool = laserHeld ? 'laser' : tool;
  const { hiddenLayers } = state;
  const hoveredLayer = layers.find(({ id }) => id === state.hoveredLayer);
  const layout = layoutFor(map);
  const containerRef = useRef<HTMLDivElement>(null);
  const [contentRenderer] = useState(() => new ContentRenderer());
  const contentRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => () => contentRenderer.dispose(), [contentRenderer]);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const pickRef = useRef<HTMLCanvasElement>(null);
  const laserRef = useRef<HTMLCanvasElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const gestureOriginRef = useRef<Point | null>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const [size, setSize] = useState<Size | null>(null);
  const viewRef = useRef(view);
  const lastPropViewRef = useRef(view);
  const lastCommittedByCanvasRef = useRef<View | null>(null);
  const sizeRef = useRef(size);
  const pendingViewRef = useRef<View | null>(null);
  const viewRafRef = useRef<number | null>(null);
  const wheelFlushTimerRef = useRef<number | null>(null);
  const cornerButtonRef = useRef<HTMLButtonElement | null>(null);
  const pointerPositionRef = useRef<Point | null>(null);
  const layerBadgeRef = useRef<HTMLDivElement>(null);
  const pointedByHandRef = useRef(false);
  const clearHoverRef = useRef<() => void>(() => {});
  const clearCanvasHover = useCallback(() => clearHoverRef.current(), []);
  const [gestureSnapshot, setGestureSnapshot] = useState<Gesture | null>(null);
  const gesture =
    (gestureSnapshot?.kind === 'move' &&
      (readOnly || !stillGrabbed(map, gestureSnapshot, gmMode))) ||
    (gestureSnapshot?.kind === 'facing' &&
      (readOnly || !stillFacingGrabbed(map, gestureSnapshot, gmMode))) ||
    (gestureSnapshot?.kind === 'stroke' &&
      (readOnly || !isEditableLayer(map, gestureSnapshot.trace.layer, gmMode)))
      ? null
      : gestureSnapshot;
  const emojiVersion = useSyncExternalStore(emoji.subscribe, emoji.getVersion);

  const cancelPendingView = () => {
    if (wheelFlushTimerRef.current != null) {
      window.clearTimeout(wheelFlushTimerRef.current);
      wheelFlushTimerRef.current = null;
    }
    if (viewRafRef.current != null) {
      window.cancelAnimationFrame(viewRafRef.current);
      viewRafRef.current = null;
    }
  };

  useLayoutEffect(() => {
    if (view !== lastPropViewRef.current) {
      lastPropViewRef.current = view;
      if (view !== lastCommittedByCanvasRef.current) {
        cancelPendingView();
        pendingViewRef.current = null;
      }
    }
    viewRef.current = pendingViewRef.current ?? view;
    sizeRef.current = size;
  }, [view, size]);

  const takePendingView = (): View | null => {
    cancelPendingView();
    const pending = pendingViewRef.current;
    pendingViewRef.current = null;
    if (pending == null) return null;
    viewRef.current = pending;
    // React skips a view that is already published, and with it the final native-resolution paint.
    return pending === lastCommittedByCanvasRef.current ? { ...pending } : pending;
  };
  const takeLiveView = useEffectEvent(takePendingView);
  useLayoutEffect(() => {
    if (flushLiveViewRef == null) return;
    const flush = () => takeLiveView();
    flushLiveViewRef.current = flush;
    return () => {
      if (flushLiveViewRef.current === flush) flushLiveViewRef.current = null;
    };
  }, [flushLiveViewRef]);

  const updateGesture = (next: Gesture | null) => {
    // A pointer event can arrive before React renders the preceding update.
    gestureRef.current = next;
    if (next == null) gestureOriginRef.current = null;
    setGestureSnapshot(next);
  };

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
  const topFacingLayerAt = (point: Point): Layer | null => {
    const key = cellKey(point.x, point.y);
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i]!;
      const cell = layer.cells[key];
      if (cell == null) continue;
      if (layer.kind === 'mask') {
        if (!gmMode) return null;
        continue;
      }
      if (isWallText(cell.text)) return null;
      if (cell.text !== '' || cell.badge !== '') return layer;
    }
    return null;
  };

  const facingGrabAt = (point: Point): FacingGrab | null => {
    if (!isInside(map, point.x, point.y)) return null;
    const key = cellKey(point.x, point.y);
    const currentLayer = findLayer(map, state.layer);
    const currentEditable =
      currentLayer != null &&
      currentLayer.kind !== 'mask' &&
      !state.hiddenLayers.has(state.layer) &&
      isLayerViewable(currentLayer, gmMode);
    if (selection.has(key)) {
      const targets: FacingTarget[] = [];
      if (state.moveLayerMode === 'all') {
        for (const selectedKey of selection) {
          const targetPoint = parseCellKey(selectedKey);
          const layer = topFacingLayerAt(targetPoint);
          if (layer != null) targets.push({ layer: layer.id, point: targetPoint });
        }
      } else if (currentEditable) {
        const allowBgOnly = state.moveLayerMode === 'current';
        for (const selectedKey of selection) {
          const targetPoint = parseCellKey(selectedKey);
          if (isMaskedAbove(map.layers, state.layer, targetPoint.x, targetPoint.y, gmMode)) {
            continue;
          }
          const cell = currentLayer.cells[selectedKey] ?? null;
          if (canSetCellFacing(cell, allowBgOnly)) {
            targets.push({ layer: state.layer, point: targetPoint });
          }
        }
      }
      return targets.length > 0
        ? {
            layers: [...new Set(targets.map(({ layer }) => layer))],
            targets,
            switchLayer: null,
          }
        : null;
    }
    if (state.moveLayerMode === 'current') {
      if (!currentEditable || isMaskedAbove(map.layers, state.layer, point.x, point.y, gmMode)) {
        return null;
      }
      const cell = currentLayer.cells[key] ?? null;
      return canSetCellFacing(cell, true)
        ? { layers: [state.layer], targets: [{ layer: state.layer, point }], switchLayer: null }
        : null;
    }
    const targetLayer = topFacingLayerAt(point);
    if (targetLayer == null) return null;
    return {
      layers: [targetLayer.id],
      targets: [{ layer: targetLayer.id, point }],
      switchLayer: state.moveLayerMode === 'auto' ? targetLayer.id : null,
    };
  };

  const altFacingMode = activeTool === 'move' && modifiers.alt && !modifiers.ctrl;
  const findGrabAt = altFacingMode ? facingGrabAt : grabAt;
  const hoverGrab = activeTool === 'move' && hover != null ? findGrabAt(hover) : null;
  const hoverGrabbable = hoverGrab != null;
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
    if (gesture?.kind === 'stroke') {
      const { trace } = gesture;
      if ('path' in trace) {
        const tip = trace.path.points.at(-1);
        return tip == null ? [] : [tip];
      }
      if (hover == null) return [];
      return trace.stroke.tool === 'text'
        ? [hover]
        : brushFootprint(map, hover, trace.stroke.brushSize, trace.stroke.brushShape);
    }
    if (hover == null || gesture != null) return [];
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
    gesture,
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
    const strokeSelection =
      gesture != null && 'selection' in gesture ? gesture.selection : wallTrace?.selection;
    const { allowed, blocked } = partitionStrokeCells(
      stroke,
      layer,
      strokeSelection ?? selectionForStroke(selection, selectionOffscreen, hoverCells),
      hoverCells,
      map.grid,
      map.layers,
      gmMode,
    );
    const blockedBrush = blocked.length
      ? { cells: blocked, pressed: gesture != null, multiCell: hoverCells.length > 1 }
      : null;
    const changes =
      gesture != null || stroke.tool === 'wall' || allowed.length === 0
        ? NO_CHANGES
        : hoverChanges(map, layers, stroke, layer.id, allowed, gmMode);
    if (stroke.tool !== 'eraser')
      return { blockedBrush, hasNoEffect: false, erasing: null, changes };
    const erasing: PendingErasure | null =
      changes.length === 0
        ? null
        : { layer: layer.id, cells: new Set(changes.map(({ x, y }) => cellKey(x, y))) };
    const hasNoEffect =
      gesture != null && 'lastStepReachedNewContent' in gesture
        ? !gesture.lastStepReachedNewContent
        : erasing == null;
    return { blockedBrush, hasNoEffect, erasing, changes: NO_CHANGES };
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
  const hoverPreview = brushPreview?.changes ?? NO_CHANGES;
  const erasing = brushPreview?.erasing ?? null;

  const moveGesture = gesture?.kind === 'move' ? gesture : null;
  const move = useMemo(
    () => (moveGesture == null ? null : moveResult(map, moveGesture, gmMode)),
    [map, moveGesture, gmMode],
  );
  const facingGesture = gesture?.kind === 'facing' ? gesture : null;
  const facingCommand = useMemo(
    () =>
      facingGesture?.preview == null
        ? null
        : updateCellsFacing(map, facingGesture.targets, facingGesture.preview.facing, gmMode),
    [map, facingGesture, gmMode],
  );
  const trace = gesture?.kind === 'stroke' ? gesture.trace : null;
  const preview = useMemo(() => {
    const command =
      trace != null ? strokeCommand(map, trace, gmMode) : (move?.command ?? facingCommand);
    return command?.changes ?? hoverPreview;
  }, [map, trace, move, facingCommand, hoverPreview, gmMode]);

  const display = useMapDisplay();
  const shownLayers = useMemo(() => display.layers(layers), [display, layers]);
  const shownPreview = useMemo(
    () =>
      display.isEnabled
        ? preview.map((change) => ({
            ...change,
            after: change.after && display.cell(change.after),
          }))
        : preview,
    [display, preview],
  );
  const editedLayerId = soleEditedLayerId(gesture);
  const editing = editedLayerId != null;
  const layerIdOnBadge = (): LayerId | null => {
    if (activeTool !== 'move') return editedLayerId;
    if (state.moveLayerMode === 'all') return null;
    if (gesture != null) return editedLayerId;
    if (hover == null) return null;
    if (state.moveLayerMode === 'current') return state.layer;
    return hoverGrab == null ? null : soleLayer(hoverGrab.layers);
  };
  const badgeLayerId = layerIdOnBadge();
  const badgeLayer = badgeLayerId == null ? null : findLayer(map, badgeLayerId);
  const badgeKey = `${badgeLayer?.id}:${gestureActive ? 'pressed' : 'hover'}`;
  const focus = hoveredLayer?.id ?? state.layer;
  const focusIndex = layers.findIndex(({ id }) => id === focus);
  const levels = levelsAround(layers.length, focusIndex);
  const raisedRef = useLayerShift(
    layerShift,
    state.layer,
    editing,
    hoveredLayer != null,
    focusIndex < 0 ? 0 : Math.max(levels.upper, levels.lower),
    () => {
      draw();
      const cursorMarksGround = hoverCells.length > 0 && levels.lower > 0;
      if (cursorMarksGround) redrawOverlay();
    },
  );
  const spotlightRef = useLayerSpotlight(
    isCellStrokeTool(tool),
    gesture != null || hoveredLayer != null,
    draw,
  );
  function currentPresentation(): LayerPresentation {
    const raised = raisedRef.current;
    if (raised > 0) return { kind: 'shift', focus, raised };
    return layerShift === 'off' && hoveredLayer != null
      ? { kind: 'dim', focus }
      : { kind: 'normal' };
  }
  function draw(activeView: View = viewRef.current) {
    const container = contentRef.current;
    if (container == null || size == null) return;
    contentRenderer.draw(
      container,
      {
        layout,
        map,
        view: activeView,
        ...size,
        emoji,
        emojiVersion,
        layers: shownLayers,
        preview: shownPreview,
        presentation: currentPresentation(),
        gmMode,
        erasing,
        ratio: window.devicePixelRatio || 1,
      },
      { focus: state.layer, progress: spotlightRef.current },
      pendingViewRef.current != null,
    );
  }
  const repaint = useEffectEvent(() => draw(pendingViewRef.current ?? view));
  useLayoutEffect(() => {
    repaint();
  }, [
    raisedRef,
    layout,
    map,
    shownPreview,
    erasing,
    view,
    size,
    emoji,
    emojiVersion,
    shownLayers,
    focus,
    layerShift,
    hoveredLayer,
    gmMode,
  ]);

  const entranceScene = useMemo(
    (): ContentScene | null =>
      size == null
        ? null
        : { layout, map, view, ...size, emoji, layers, presentation: { kind: 'normal' }, gmMode },
    [layout, map, view, size, emoji, layers, gmMode],
  );
  useLayerEntrance(contentRef, entranceScene);

  // Kept free of `hover` so the note rails and laser overlay do not update on every hovered cell.
  const rulers = useMemo(
    () => computeRulers(state.coordinates, map, view, size, rulerInsets),
    [state.coordinates, map, view, size, rulerInsets],
  );
  const { axesLayout } = rulers;
  const cornerAnchor = axesLayout ?? rulers.hoverAnchor;
  const overlayRulers = useMemo(() => overlayRulersFor(rulers, hover), [rulers, hover]);
  const displayedSelection = move?.selection ?? selection;
  const selectionOutline = gesture?.kind === 'rect' ? gesture.rect : null;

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
    laserTracker,
    laserRef,
    map,
    layout,
    view,
    viewRef,
    size,
    sizeRef,
    containerRef,
    axesLayout,
    visiblePeers: peers,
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

  const notesOverlay = useMapNotesOverlay({
    map,
    layout,
    view,
    pendingViewRef,
    size,
    axesLayout,
    viewportArea,
    notes,
    activeLayerId: readOnly ? null : state.layer,
    readOnly,
    gmMode,
    isTouch,
    hover,
    gestureActive,
    laserHeld,
    highlightCells,
    selectedNoteCell,
    onClearHover: clearCanvasHover,
    onFocusEditor,
    onSelectNoteCell,
  });

  const handleContainerResize = useEffectEvent((measured: Size, firstMeasurement: boolean) => {
    setSize(measured);
    if (firstMeasurement) onMeasured();
  });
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
      const first = !measuredOnce;
      measuredOnce = true;
      handleContainerResize(measured, first);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const paintOverlay = (activeView: View, rulers: OverlayRulers | null, live: boolean) => {
    const ctx = prepareCanvas(overlayRef.current, size);
    if (ctx == null || size == null) return;
    drawOverlay(ctx, layout, activeView, size.width, size.height, {
      selection: displayedSelection,
      highlightSelection,
      highlightCells: live ? notesOverlay.liveHighlightCells : notesOverlay.effectiveHighlightCells,
      noteLeaders: live ? notesOverlay.liveLeadersFor(activeView) : notesOverlay.noteLeaders,
      cursor:
        live || hoverCells.length === 0
          ? null
          : {
              pointedCell: hover,
              cells: hoverCells,
              pressed: gesture != null,
              hasNoEffect: brushPreview?.hasNoEffect ?? false,
              offsetToLowestLayer: offsetToLowestLayer(
                layers,
                activeView.cellSize,
                currentPresentation(),
              ),
            },
      blockedBrush: live ? null : blockedBrush,
      rect: live ? null : selectionOutline,
      peers,
      rulers,
    });
  };
  function redrawOverlay() {
    const pending = pendingViewRef.current;
    // Once React has rendered the pending view, the full overlay matches it.
    if (pending != null && pending !== view && size != null) {
      const liveRulers = computeRulers(state.coordinates, map, pending, size, rulerInsets);
      paintOverlay(pending, overlayRulersFor(liveRulers, null), true);
    } else {
      paintOverlay(view, overlayRulers, false);
    }
  }
  const repaintOverlay = useEffectEvent(redrawOverlay);
  useLayoutEffect(() => {
    repaintOverlay();
  }, [
    layout,
    view,
    size,
    displayedSelection,
    highlightSelection,
    notesOverlay.effectiveHighlightCells,
    notesOverlay.noteLeaders,
    hover,
    hoverCells,
    brushPreview,
    gesture,
    layers,
    focus,
    selectionOutline,
    peers,
    overlayRulers,
  ]);

  const redrawCanvases = useEffectEvent(() => {
    repaint();
    repaintOverlay();
    pickOverlay.drawPickFrame(performance.now());
    laserOverlay.drawLaserFrame(Date.now());
  });
  // A GPU reset empties every canvas, and each one is restored by its own event.
  useEffect(() => {
    const container = containerRef.current;
    if (container == null) return;
    let frame: number | null = null;
    const onRestored = () => {
      frame ??= window.requestAnimationFrame(() => {
        frame = null;
        redrawCanvases();
      });
    };
    // The event does not bubble, so it has to be captured.
    container.addEventListener('contextrestored', onRestored, true);
    return () => {
      container.removeEventListener('contextrestored', onRestored, true);
      if (frame != null) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(
    () => () => {
      if (viewRafRef.current != null) window.cancelAnimationFrame(viewRafRef.current);
      if (wheelFlushTimerRef.current != null) window.clearTimeout(wheelFlushTimerRef.current);
    },
    [],
  );

  const clearWheelFlushTimer = () => {
    if (wheelFlushTimerRef.current != null) {
      window.clearTimeout(wheelFlushTimerRef.current);
      wheelFlushTimerRef.current = null;
    }
  };

  const actionsAnchor = useMemo(
    () =>
      !gestureActive &&
      !selectionOffscreen &&
      (highlightSelection || activeTool === 'select' || activeTool === 'move')
        ? selectionRect(layout, view, selection)
        : null,
    [gestureActive, selectionOffscreen, highlightSelection, activeTool, layout, view, selection],
  );

  const publishView = (nextView: View) => {
    viewRef.current = nextView;
    lastCommittedByCanvasRef.current = nextView;
    onViewChange(nextView);
  };

  const drawLiveView = (nextView: View) => {
    if (size == null) return;
    const liveRulers = computeRulers(state.coordinates, map, nextView, size, rulerInsets);
    const liveCorner = liveRulers.axesLayout ?? liveRulers.hoverAnchor;

    // Anchored React overlays cannot follow the canvas without a render.
    if (actionsAnchor != null || !notesOverlay.trySyncLiveView(nextView, liveRulers.axesLayout)) {
      // React needs this position for the rails, but the gesture is still live.
      // Keep the pending view so the content cache survives this render.
      publishView(nextView);
      return;
    }

    viewRef.current = nextView;
    draw(nextView);
    paintOverlay(nextView, overlayRulersFor(liveRulers, null), true);
    pickOverlay.drawPickFrame(performance.now());
    const cornerButton = cornerButtonRef.current;
    if (liveCorner != null && cornerButton != null) {
      const inset = state.coordinates === 'axes' ? 1 : 0;
      const tx = Math.round(liveCorner.rowX) - liveCorner.clipLeft + inset;
      const ty = Math.round(liveCorner.colY) - liveCorner.clipTop + inset;
      cornerButton.style.transform = cssTranslate(tx, ty);
    }
    if (laserOverlay.drawLaserFrame(Date.now())) {
      laserOverlay.startLaserLoop();
    }
  };

  // A queued frame can outlive a layer, visibility or permission change.
  const liveDrawRef = useRef(drawLiveView);
  useLayoutEffect(() => {
    liveDrawRef.current = drawLiveView;
  });

  const flushView = () => {
    const pending = takePendingView();
    if (pending != null) publishView(pending);
  };

  const scheduleView = (next: View) => {
    pendingViewRef.current = next;
    if (viewRafRef.current != null) return;
    viewRafRef.current = window.requestAnimationFrame(() => {
      viewRafRef.current = null;
      const pending = pendingViewRef.current;
      if (pending != null) liveDrawRef.current(pending);
    });
  };

  const toClientRect = ({ x, y, width, height }: Area): DOMRect => {
    const container = containerRef.current?.getBoundingClientRect();
    return new DOMRect(x + (container?.x ?? 0), y + (container?.y ?? 0), width, height);
  };
  const keepInViewportArea = () => ({
    padding: ACTIONS_GAP,
    ...(viewportArea != null && { boundary: toClientRect(viewportArea) }),
  });
  const { refs, floatingStyles } = useFloating({
    placement: 'top',
    middleware: [
      offset(ACTIONS_GAP),
      flip(keepInViewportArea, [viewportArea]),
      // Also vertically, for a selection that leaves no room above or below it.
      shift(() => ({ ...keepInViewportArea(), crossAxis: true }), [viewportArea]),
    ],
    whileElementsMounted: autoUpdate,
  });
  const { setFloating } = useFloatingSetters(refs);
  useLayoutEffect(() => {
    if (actionsAnchor == null) return;
    refs.setPositionReference({ getBoundingClientRect: () => toClientRect(actionsAnchor) });
  }, [refs, actionsAnchor]);

  const onWheel = useEffectEvent((event: WheelEvent) => {
    const isZoom = event.ctrlKey || event.metaKey;
    if (!isZoom && event.target instanceof Element) {
      if (event.target.closest('[data-canvas-wheel-ignore]') != null) return;
      const scrollable = event.target.closest('[data-canvas-wheel-scroll]');
      if (scrollable != null && scrollable.scrollHeight > scrollable.clientHeight + 1) {
        return;
      }
    }
    event.preventDefault();
    const base = pendingViewRef.current ?? viewRef.current;
    if (isZoom) {
      const { x, y } = localPosition(event, containerRef.current);
      scheduleView(zoomView(base, Math.exp(-event.deltaY * 0.002), x, y));
    } else {
      const dx = event.shiftKey ? event.deltaY : event.deltaX;
      const dy = event.shiftKey ? 0 : event.deltaY;
      scheduleView({ ...base, x: base.x - dx, y: base.y - dy });
    }
    clearWheelFlushTimer();
    wheelFlushTimerRef.current = window.setTimeout(() => {
      wheelFlushTimerRef.current = null;
      flushView();
    }, WHEEL_FLUSH_MS);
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
      : layout.cellAt(viewRef.current, position.x, position.y);
  const placeLayerBadge = () => {
    const badge = layerBadgeRef.current;
    const pointer = pointerPositionRef.current;
    if (badge == null || pointer == null || size == null) return;
    const { x, y } = pointerBadgePosition(
      pointer,
      { width: badge.offsetWidth, height: badge.offsetHeight },
      size,
      pointedByHandRef.current,
    );
    badge.style.transform = cssTranslate(x, y);
  };
  const placeShownLayerBadge = useEffectEvent(placeLayerBadge);
  useLayoutEffect(() => placeShownLayerBadge(), [badgeKey, size]);
  const hoverAt = (position: Point | null) => {
    pointerPositionRef.current = position;
    placeLayerBadge();
    const point = position == null ? null : cellAtPointer(position);
    setOverRuler(position != null && point == null);
    const cell = point != null && isInside(map, point.x, point.y) ? point : null;
    if (hover?.x !== cell?.x || hover?.y !== cell?.y) onHover(cell);
    laserOverlay.syncLaserPreview(position);
  };
  useLayoutEffect(() => {
    clearHoverRef.current = () => hoverAt(null);
  });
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
      lastStepReachedNewContent: hasUntouchedContent(map, trace, allowed),
      trace: traceStroke(map, trace, allowed),
    });
  };

  const wallPathAt = (trace: WallStrokeTrace, position: Point, previous: Point, shift: boolean) => {
    const overRuler = isInsideRulers(axesLayout, position.x, position.y);
    const activeView = viewRef.current;
    if (isHexGrid(map.grid)) {
      return extendHexWallPath(
        map,
        layout,
        activeView,
        trace.path,
        overRuler ? null : position,
        shift,
      );
    }
    return extendWallPath(
      map,
      trace.path,
      screenToMapPoint(activeView, previous),
      overRuler ? null : screenToMapPoint(activeView, position),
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

  useImperativeHandle(cancelOngoingGestureRef, () => () => {
    for (const pointerId of pointersRef.current.keys()) {
      laserOverlay.finishDraftLaserForPointer(pointerId, null);
      if (containerRef.current?.hasPointerCapture(pointerId))
        containerRef.current.releasePointerCapture(pointerId);
    }
    pointersRef.current.clear();
    flushView();
    updateGesture(null);
    hoverAt(null);
  });

  // What was drawn so far refers to coordinates which now belong to other cells.
  const cancelMisplacedGesture = useEffectEvent(() => {
    const kind = gestureRef.current?.kind;
    if (kind != null && kind !== 'pan' && kind !== 'pinch') updateGesture(null);
  });
  useEffect(() => cancelMisplacedGesture(), [map.grid, map.width, map.height]);

  const cancelStaleGesture = useEffectEvent(() => {
    const current = gestureRef.current;
    if (
      (current?.kind === 'move' && (readOnly || !stillGrabbed(map, current, gmMode))) ||
      (current?.kind === 'facing' && (readOnly || !stillFacingGrabbed(map, current, gmMode)))
    ) {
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

  const captureContainerOrigin = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    gestureOriginRef.current = rect == null ? { x: 0, y: 0 } : { x: rect.left, y: rect.top };
  };

  const startPinch = () => {
    const [a, b] = [...pointersRef.current.values()];
    if (a == null || b == null) return;
    captureContainerOrigin();
    updateGesture({
      kind: 'pinch',
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: midpoint(a, b),
      view: pendingViewRef.current ?? viewRef.current,
    });
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    onFocusEditor();
    if (wheelFlushTimerRef.current != null) flushView();
    const position = localPosition(event, containerRef.current);
    pointersRef.current.set(event.pointerId, position);
    pointedByHandRef.current = event.pointerType !== 'mouse';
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
      captureContainerOrigin();
      updateGesture({
        kind: 'pan',
        start: position,
        view: pendingViewRef.current ?? viewRef.current,
      });
      return;
    }
    if (event.button !== 0) return;
    if (notesOverlay.activeSelectedNoteCell != null && activeTool !== 'pan') {
      notesOverlay.clearBottomCard();
    }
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
        lastStepReachedNewContent: true,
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
        if (mods.alt && !mods.ctrl) {
          const grab = facingGrabAt(point);
          if (grab == null) return;
          if (grab.switchLayer != null && grab.switchLayer !== state.layer) {
            dispatch({ type: 'setLayer', layer: grab.switchLayer });
          }
          const grabbed: GrabbedCell[] = grab.targets.map(({ layer, point: target }) => ({
            layer,
            key: cellKey(target.x, target.y),
            cell: getCell(map, layer, target.x, target.y),
          }));
          updateGesture({
            kind: 'facing',
            layers: grab.layers,
            targets: grab.targets,
            grabbed,
            anchorCell: point,
            startPixel: position,
            preview: null,
          });
          return;
        }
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
          ? (getVisibleCell(withoutMasks(layers), point.x, point.y, { grid: map.grid }) ??
            getVisibleCell(layers, point.x, point.y, { grid: map.grid }))
          : getVisibleCell(layers, point.x, point.y, { stopAtMask: true, grid: map.grid });
        if (cell == null) return;
        pickOverlay.triggerPickPop(point, display.cell(cell));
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

  const resolveFacingPreview = (
    facingGesture: FacingGesture,
    position: Pixel,
  ): FacingPreview | null => {
    const dragged =
      facingGesture.preview != null ||
      Math.hypot(position.x - facingGesture.startPixel.x, position.y - facingGesture.startPixel.y) >
        FACING_DRAG_SLOP_PX;
    if (!dragged) return null;
    const activeView = viewRef.current;
    const center = layout.center(activeView, facingGesture.anchorCell);
    return {
      facing: snapFacing(
        map.grid,
        position.x - center.x,
        position.y - center.y,
        facingDeadzone(activeView.cellSize),
      ),
    };
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const origin = gestureOriginRef.current;
    const position =
      origin != null && isPanningOrPinching()
        ? { x: event.clientX - origin.x, y: event.clientY - origin.y }
        : localPosition(event, containerRef.current);
    pointedByHandRef.current = event.pointerType !== 'mouse';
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
        scheduleView({
          ...zoomed,
          x: zoomed.x + mid.x - gesture.mid.x,
          y: zoomed.y + mid.y - gesture.mid.y,
        });
        return;
      }
      case 'pan':
        scheduleView({
          ...gesture.view,
          x: gesture.view.x + position.x - gesture.start.x,
          y: gesture.view.y + position.y - gesture.start.y,
        });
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
        if (point == null || samePoint(point, gesture.last)) return;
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
        if (point != null && !samePoint(point, gesture.to)) {
          updateGesture({
            ...gesture,
            to: point,
            moved: gesture.moved || !samePoint(point, gesture.from),
          });
        }
        return;
      }
      case 'facing': {
        const nextPreview = resolveFacingPreview(gesture, position);
        if (
          nextPreview?.facing !== gesture.preview?.facing ||
          (nextPreview == null) !== (gesture.preview == null)
        ) {
          updateGesture({ ...gesture, preview: nextPreview });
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
    if (gesture.kind === 'pan') {
      flushView();
      updateGesture(null);
      if (!cancelled && notesOverlay.marginMode === 'none' && (readOnly || activeTool === 'pan')) {
        const position = localPosition(event, containerRef.current);
        if (Math.hypot(position.x - gesture.start.x, position.y - gesture.start.y) <= 6) {
          notesOverlay.handleSmallScreenTap(cellAtPointer(position));
        }
      }
      return;
    }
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
        if ('path' in trace && !samePoint(position, previous)) {
          trace = { ...trace, path: wallPathAt(trace, position, previous, event.shiftKey) };
        }
        const { stroke } = trace;
        const textSymbol =
          stroke.tool === 'text' ? splitCellText(stroke.text, map.grid).inline : '';
        const symbols =
          stroke.tool === 'text'
            ? [
                isSymbol(stroke.badge, 'badge') ? stroke.badge : '',
                isSymbol(textSymbol) ? textSymbol : '',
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
        const atOrigin = samePoint(destination, gesture.from);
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
      case 'facing': {
        if (readOnly || !stillFacingGrabbed(map, gesture, gmMode)) {
          if (!readOnly) onMoveCancelled();
          return;
        }
        const facing = resolveFacingPreview(gesture, position)?.facing ?? null;
        dispatch({
          type: 'edit',
          edit: {
            type: 'execute',
            revision: state.mapRevision,
            command: updateCellsFacing(map, gesture.targets, facing, gmMode),
          },
        });
        return;
      }
    }
  };

  const handleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const isOnOverlay = event.target !== event.currentTarget;
    if (isOnOverlay || activeTool !== 'select' || event.detail < 2) return;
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
    if (gesture?.kind === 'facing') return 'cursor-crosshair';
    if (gesture?.kind === 'move') return gesture.copy ? 'cursor-copy' : 'cursor-grabbing';
    if (gesture?.kind === 'pan') return 'cursor-grabbing';
    if (activeTool === 'pan') return 'cursor-grab';
    if (overRuler) return 'cursor-default';
    if (activeTool === 'move') {
      if (!hoverGrabbable) return 'cursor-default';
      if (altFacingMode) return 'cursor-crosshair';
      return modifiers.ctrl ? 'cursor-copy' : 'cursor-grab';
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
      <div
        ref={contentRef}
        className="pointer-events-none absolute inset-0 isolate overflow-clip"
      />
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
        />
      )}
      {notesOverlay.marginRails.length > 0 && (
        <div
          data-interactive={!laserHeld && !gestureActive ? 'true' : undefined}
          className="group/rails pointer-events-none absolute inset-0 isolate"
        >
          <MarginNotes
            grid={grid}
            rails={notesOverlay.marginRails}
            notesByKey={notesOverlay.notesByKey}
            activeKeys={notesOverlay.activeNoteKeys}
            expandedCardKey={notesOverlay.activeExpandedCardKey}
            editingKey={notesOverlay.activeEditKey}
            readOnly={readOnly}
            isTouch={isTouch}
            twemojiBaseUrl={twemojiBaseUrl}
            onRailElement={notesOverlay.handleRailElement}
            onHoverChange={notesOverlay.handleNoteHoverChange}
            onLocate={onLocateNote}
            onToggleExpanded={notesOverlay.handleToggleCardExpanded}
            onStartEdit={notesOverlay.handleStartEditNote}
          />
        </div>
      )}
      {size != null && notesOverlay.liftedNotes.length > 0 && (
        <LiftedMarginNotes
          grid={grid}
          notes={notesOverlay.liftedNotes}
          viewport={size}
          twemojiBaseUrl={twemojiBaseUrl}
        />
      )}
      {notesOverlay.activeEditingNote != null && (
        <MarginNoteEditor
          key={notesOverlay.activeEditingNote.sessionId}
          grid={grid}
          note={notesOverlay.activeEditingNote.note}
          mirrored={
            notesOverlay.activeEditingNote.side === 'left' &&
            notesOverlay.activeEditingNote.fromNoteRail
          }
          showLayerIcon={notesOverlay.activeEditingNote.showLayerIcon}
          left={notesOverlay.activeEditingNote.rect.x}
          top={notesOverlay.activeEditingNote.rect.y}
          width={notesOverlay.activeEditingNote.rect.width}
          maxHeight={notesOverlay.activeEditingNote.maxHeight}
          stale={notesOverlay.activeEditingNote.stale}
          twemojiBaseUrl={twemojiBaseUrl}
          onHeightChange={notesOverlay.setEditingCardHeight}
          onStopEdit={notesOverlay.handleStopEditNote}
          onHighlightPoints={notesOverlay.setEditHighlightPoints}
          onEditCellText={onEditCellText}
        />
      )}
      {notesOverlay.bottomCardRect != null && notesOverlay.activeSelectedNoteCell != null && (
        <BottomNoteCard
          key={cellKey(
            notesOverlay.activeSelectedNoteCell.x,
            notesOverlay.activeSelectedNoteCell.y,
          )}
          grid={grid}
          point={notesOverlay.activeSelectedNoteCell}
          left={notesOverlay.bottomCardRect.x}
          top={notesOverlay.bottomCardRect.y}
          width={notesOverlay.bottomCardRect.width}
          maxHeight={notesOverlay.bottomCardRect.maxHeight}
          notes={notesOverlay.bottomCardNotes}
          editingNote={notesOverlay.activeBottomCardEditNote}
          editingStale={notesOverlay.bottomCardEditStale}
          readOnly={readOnly}
          twemojiBaseUrl={twemojiBaseUrl}
          onHeightChange={notesOverlay.setBottomCardHeight}
          onHighlightPoints={notesOverlay.setBottomCardHighlightPoints}
          onStartEdit={notesOverlay.handleStartBottomCardEdit}
          onStopEdit={notesOverlay.handleStopBottomCardEdit}
          onEditCellText={onEditCellText}
          onClose={notesOverlay.clearBottomCard}
        />
      )}
      {badgeLayer != null && (
        <div
          key={badgeKey}
          ref={layerBadgeRef}
          aria-hidden
          className="bg-tooltip-bg text-tooltip-text animate-pointer-badge-dim pointer-events-none absolute top-0 left-0 flex max-w-40 items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs shadow-sm"
        >
          <Icon icon={layerIconComponent(badgeLayer)} noStrut className="h-3 w-3 shrink-0" />
          <span className="truncate">{formatLayerName(intl, badgeLayer.name)}</span>
        </div>
      )}
      {actionsAnchor != null && (
        <div
          ref={setFloating}
          style={{
            ...floatingStyles,
            maxWidth: viewportArea == null ? undefined : viewportArea.width - ACTIONS_GAP * 2,
          }}
          {...canvasEventShield}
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
}

const RulerCornerButton: FC<RulerCornerButtonProps> = ({
  buttonRef,
  anchor,
  axesShown,
  label,
  interactive,
  onHoverClear,
  onToggle,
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
          'focus-visible:ring-border-focus absolute flex cursor-pointer items-center justify-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset',
          interactive ? 'pointer-events-auto' : 'pointer-events-none',
          axesShown
            ? 'bg-transparent text-[#1d4ed8] hover:bg-[#dbeafe]/75 active:bg-[#bfdbfe]/85'
            : 'rounded-[4px] border border-[#d1d5db] bg-[#f3f4f6]/90 text-[#6b7280] shadow-xs hover:border-[#93c5fd] hover:bg-[#eff6ff] hover:text-[#1d4ed8] active:bg-[#dbeafe]',
        )}
        style={{
          top: 0,
          left: 0,
          transform: cssTranslate(
            Math.round(anchor.rowX) - anchor.clipLeft + inset,
            Math.round(anchor.colY) - anchor.clipTop + inset,
          ),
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
          onClick: onToggle,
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

function* selectionCorners(layout: Layout, view: View, selection: Selection): Generator<Pixel> {
  for (const key of selection) yield* layout.corners(view, parseCellKey(key));
}

const selectionRect = (layout: Layout, view: View, selection: Selection) =>
  selection.size === 0 ? null : boundsOfPoints(selectionCorners(layout, view, selection));
