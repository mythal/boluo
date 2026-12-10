import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/react';
import { useFloatingSetters } from '@boluo/ui/hooks/useFloatingSetters';
import clsx from 'clsx';
import {
  type Dispatch,
  type FC,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { ChangeSet, type Command, type CommandKind, applyCommand } from '../command';
import { line } from '../geometry';
import {
  type Color,
  type GridMap,
  type Layer,
  type LayerId,
  type Point,
  cellKey,
  getCell,
  getVisibleCell,
  isInside,
  parseCellKey,
  topmostLayerAt,
} from '../model';
import {
  type CellPatch,
  type MoveResult,
  brushFootprint,
  moveSelection,
  patchCell,
} from '../operations';
import {
  type Selection,
  type SelectionMode,
  combineSelection,
  rectSelection,
  selectSimilar,
} from '../selection';
import { isSymbol } from '../presets';
import { isSingleEmoji, normalizeBadge, normalizeText } from '../text';
import { type Layout, layoutFor } from './layout';
import { type PeerCursor, drawContent, drawOverlay } from './render';
import {
  type MapRevision,
  type EditorAction,
  type EditorState,
  type Modifiers,
  isStale,
  type View,
  effectivePaintTarget,
  effectiveSelectionMode,
  visibleLayers,
  zoomView,
} from './state';
import { type TwemojiCache } from './twemoji';

type Stroke =
  | {
      readonly tool: 'brush';
      readonly patch: CellPatch;
      readonly brushSize: number;
    }
  | {
      readonly tool: 'eraser';
      readonly brushSize: number;
    }
  | {
      readonly tool: 'text';
      readonly text: string;
      readonly fg: Color;
      readonly badge: string;
    };

const STROKE_COMMANDS: Record<Stroke['tool'], CommandKind> = {
  brush: 'paint',
  eraser: 'erase',
  text: 'text',
};

interface StrokeGesture {
  readonly kind: 'stroke';
  readonly stroke: Stroke;
  readonly revision: MapRevision;
  readonly layer: LayerId;
  readonly selection: Selection;
  readonly changes: ChangeSet;
  readonly last: Point;
  readonly command: Command | null;
}

interface MoveGesture extends Grab {
  readonly kind: 'move';
  readonly revision: MapRevision;
  readonly from: Point;
  readonly to: Point;
  readonly copy: boolean;
  readonly result: MoveResult;
}

type Gesture =
  | StrokeGesture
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
  readonly layer: LayerId;
  readonly selection: Selection;
}

const sameCell = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;

const moveTo = (map: GridMap, gesture: MoveGesture, to: Point): MoveGesture => {
  if (sameCell(gesture.to, to)) return gesture;
  const { layer, selection, from, copy } = gesture;
  return { ...gesture, to, result: moveSelection(map, layer, selection, from, to, copy) };
};

interface Size {
  readonly width: number;
  readonly height: number;
}

interface Props {
  state: EditorState;
  readOnly: boolean;
  dispatch: Dispatch<EditorAction>;
  panning: boolean;
  layers: readonly Layer[];
  emoji: TwemojiCache;
  hover: Point | null;
  onHover: (cell: Point | null) => void;
  peers: readonly PeerCursor[];
  onMeasured: () => void;
  onFocusEditor: () => void;
  onFocusText: () => void;
  selectionActions: ReactNode;
}

export const MapCanvas: FC<Props> = ({
  state,
  readOnly,
  dispatch,
  panning,
  layers,
  emoji,
  hover,
  onHover,
  peers,
  onMeasured,
  onFocusEditor,
  onFocusText,
  selectionActions,
}) => {
  const { map, view, selection } = state;
  const tool = readOnly ? 'pan' : state.tool;
  const { hiddenLayers } = state;
  const hoveredLayer = layers.find(({ id }) => id === state.hoveredLayer);
  const dimExcept = hoveredLayer?.id ?? (state.dimOtherLayers ? state.layer : null);
  const layout = layoutFor(map);
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const [size, setSize] = useState<Size | null>(null);
  const [gestureSnapshot, setGestureSnapshot] = useState<Gesture | null>(null);
  const gesture =
    gestureSnapshot != null &&
    'revision' in gestureSnapshot &&
    isStale(gestureSnapshot.revision, state)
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

  const preview =
    gesture?.kind === 'stroke'
      ? gesture.command
      : gesture?.kind === 'move'
        ? gesture.result.command
        : null;
  const displayMap = useMemo(
    () => (preview == null ? map : applyCommand(map, preview)),
    [map, preview],
  );
  const displayLayers = useMemo(
    () => (displayMap === map ? layers : visibleLayers(displayMap, hiddenLayers)),
    [displayMap, map, hiddenLayers, layers],
  );

  useEffect(() => {
    const ctx = prepareCanvas(contentRef.current, size);
    if (ctx == null || size == null) return;
    drawContent(
      ctx,
      layout,
      displayMap,
      view,
      size.width,
      size.height,
      emoji,
      displayLayers,
      dimExcept,
    );
  }, [layout, displayMap, view, size, emoji, emojiVersion, displayLayers, dimExcept]);

  const grabAt = (point: Point): Grab | null => {
    const key = cellKey(point.x, point.y);
    if (selection.has(key)) return { source: 'selection', layer: state.layer, selection };
    if (!isInside(map, point.x, point.y)) return null;
    const layer = state.autoSelectLayer
      ? topmostLayerAt(layers, point.x, point.y)?.id
      : state.hiddenLayers.has(state.layer) || getCell(map, state.layer, point.x, point.y) == null
        ? null
        : state.layer;
    return layer == null ? null : { source: 'cell', layer, selection: new Set([key]) };
  };
  const hoverGrabbable = tool === 'move' && hover != null && !panning && grabAt(hover) != null;
  const hoverInSelection = hover != null && selection.has(cellKey(hover.x, hover.y));
  const gestureActive = gesture != null;

  const hoverCells = useMemo((): Point[] => {
    if (hover == null || panning || gestureActive) return [];
    switch (tool) {
      case 'brush':
      case 'eraser':
        return brushFootprint(map, hover, state.brushSize);
      case 'pan':
        return [];
      case 'move':
        return hoverGrabbable && !hoverInSelection ? [hover] : [];
      default:
        return [hover];
    }
  }, [hover, panning, gestureActive, map, tool, state.brushSize, hoverGrabbable, hoverInSelection]);

  const visiblePeers = useMemo(() => peers.filter(({ x, y }) => isInside(map, x, y)), [peers, map]);
  const displayedSelection = gesture?.kind === 'move' ? gesture.result.selection : selection;
  const selectionOutline = gesture?.kind === 'rect' ? gesture.rect : null;
  useEffect(() => {
    const ctx = prepareCanvas(overlayRef.current, size);
    if (ctx == null || size == null) return;
    drawOverlay(ctx, layout, view, size.width, size.height, {
      selection: displayedSelection,
      hover: hoverCells,
      rect: selectionOutline,
      peers: visiblePeers,
    });
  }, [layout, view, size, displayedSelection, hoverCells, selectionOutline, visiblePeers]);

  const actionsAnchor = useMemo(
    () =>
      !gestureActive && (tool === 'select' || tool === 'move')
        ? selectionRect(layout, view, selection)
        : null,
    [gestureActive, tool, layout, view, selection],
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
    if (event.ctrlKey || event.metaKey) {
      dispatch({ type: 'setView', view: zoomView(view, Math.exp(-event.deltaY * 0.002), x, y) });
    } else {
      const dx = event.shiftKey ? event.deltaY : event.deltaX;
      const dy = event.shiftKey ? 0 : event.deltaY;
      dispatch({ type: 'setView', view: { ...view, x: view.x - dx, y: view.y - dy } });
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

  const pointerPositionRef = useRef<Point | null>(null);
  const hoverAt = (position: Point | null) => {
    pointerPositionRef.current = position;
    const point = position == null ? null : layout.cellAt(view, position.x, position.y);
    const cell = point != null && isInside(map, point.x, point.y) ? point : null;
    if (hover?.x !== cell?.x || hover?.y !== cell?.y) onHover(cell);
  };
  const rehover = useEffectEvent(() => hoverAt(pointerPositionRef.current));
  useEffect(() => rehover(), [view]);

  const extendStroke = (gesture: StrokeGesture, points: readonly Point[], last: Point) => {
    const { stroke, layer, selection, changes } = gesture;
    const allowed = (point: Point) =>
      isInside(map, point.x, point.y) &&
      (selection.size === 0 || selection.has(cellKey(point.x, point.y)));
    const cells =
      stroke.tool === 'text'
        ? points
        : points.flatMap((center) => brushFootprint(map, center, stroke.brushSize));
    for (const { x, y } of cells.filter(allowed)) {
      switch (stroke.tool) {
        case 'brush':
          changes.set(layer, x, y, patchCell(changes.get(layer, x, y), stroke.patch));
          break;
        case 'eraser':
          changes.set(layer, x, y, null);
          break;
        case 'text': {
          const { text, badge, fg } = stroke;
          const patch: CellPatch = text === '' ? { badge } : { text, badge, fg };
          changes.set(layer, x, y, patchCell(changes.get(layer, x, y), patch));
          break;
        }
      }
    }
    updateGesture({ ...gesture, last, command: changes.toCommand(STROKE_COMMANDS[stroke.tool]) });
  };

  const startStroke = (mods: Modifiers): Stroke | null => {
    switch (tool) {
      case 'brush': {
        const target = effectivePaintTarget(state, mods);
        return {
          tool,
          patch: { [target]: state.colors[target] },
          brushSize: state.brushSize,
        };
      }
      case 'eraser':
        return { tool, brushSize: state.brushSize };
      case 'text': {
        const text = normalizeText(state.text);
        const badge = normalizeBadge(state.badge);
        return { tool, text, fg: state.colors.fg, badge };
      }
      default:
        return null;
    }
  };

  const startMove = (from: Point, grab: Grab, copy: boolean) => {
    updateGesture({
      kind: 'move',
      revision: state.mapRevision,
      from,
      to: from,
      copy,
      ...grab,
      result: { command: null, selection: grab.selection },
    });
  };

  const startPinch = () => {
    const [a, b] = [...pointersRef.current.values()];
    if (a == null || b == null) return;
    updateGesture({
      kind: 'pinch',
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: midpoint(a, b),
      view,
    });
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    onFocusEditor();
    const position = localPosition(event, containerRef.current);
    pointersRef.current.set(event.pointerId, position);
    event.currentTarget.setPointerCapture(event.pointerId);
    hoverAt(position);
    if (pointersRef.current.size === 2) {
      startPinch();
      return;
    }
    if (pointersRef.current.size > 2) return;
    if (panning || tool === 'pan' || event.button === 1) {
      updateGesture({ kind: 'pan', start: position, view });
      return;
    }
    if (event.button !== 0) return;
    const point = layout.cellAt(view, position.x, position.y);
    const mods = eventModifiers(event);
    const stroke = startStroke(mods);
    if (stroke != null) {
      if (stroke.tool === 'text' && stroke.text === '' && stroke.badge === '') {
        // Keep native pointer focus from overriding the text input focus.
        event.preventDefault();
        onFocusText();
        return;
      }
      if (hiddenLayers.has(state.layer)) {
        dispatch({ type: 'setLayer', layer: state.layer });
      }
      const gesture: StrokeGesture = {
        kind: 'stroke',
        stroke,
        revision: state.mapRevision,
        layer: state.layer,
        selection,
        changes: new ChangeSet(map),
        last: point,
        command: null,
      };
      extendStroke(gesture, [point], point);
      return;
    }
    switch (tool) {
      case 'select': {
        const mode = effectiveSelectionMode(state, mods);
        const movable = mods.ctrl ? !mods.shift && !mods.alt : mode === 'replace';
        if (movable && selection.has(cellKey(point.x, point.y))) {
          startMove(point, { source: 'selection', layer: state.layer, selection }, mods.ctrl);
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
        if (grab == null) return;
        if (grab.layer !== state.layer) dispatch({ type: 'setLayer', layer: grab.layer });
        startMove(point, grab, mods.ctrl);
        return;
      }
      case 'picker': {
        const cell = getVisibleCell(layers, point.x, point.y);
        if (cell == null) return;
        if (cell.text !== '' || cell.badge !== '') {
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
    if (pointersRef.current.has(event.pointerId)) {
      pointersRef.current.set(event.pointerId, position);
    }
    hoverAt(position);
    const point = layout.cellAt(view, position.x, position.y);
    const gesture = gestureRef.current;
    if (gesture != null && 'revision' in gesture && isStale(gesture.revision, state)) {
      updateGesture(null);
      return;
    }
    switch (gesture?.kind) {
      case 'pinch': {
        const [a, b] = [...pointersRef.current.values()];
        if (a == null || b == null) return;
        const mid = midpoint(a, b);
        const scale = Math.hypot(a.x - b.x, a.y - b.y) / gesture.distance;
        const zoomed = zoomView(gesture.view, scale, gesture.mid.x, gesture.mid.y);
        dispatch({
          type: 'setView',
          view: {
            ...zoomed,
            x: zoomed.x + mid.x - gesture.mid.x,
            y: zoomed.y + mid.y - gesture.mid.y,
          },
        });
        return;
      }
      case 'pan':
        dispatch({
          type: 'setView',
          view: {
            ...gesture.view,
            x: gesture.view.x + position.x - gesture.start.x,
            y: gesture.view.y + position.y - gesture.start.y,
          },
        });
        return;
      case 'stroke': {
        if (sameCell(point, gesture.last)) return;
        // The text brush places only where the pointer goes; other brushes fill the gaps.
        const points =
          gesture.stroke.tool === 'text' ? [point] : line(map.grid, gesture.last, point).slice(1);
        extendStroke(gesture, points, point);
        return;
      }
      case 'rect':
        updateGesture({ ...gesture, rect: rectSelection(map, gesture.from, point) });
        return;
      case 'move':
        updateGesture(moveTo(map, gesture, point));
        return;
    }
  };

  const finishGesture = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!pointersRef.current.delete(event.pointerId)) return;
    const gesture = gestureRef.current;
    if (gesture == null) return;
    if (gesture.kind === 'pinch') {
      if (pointersRef.current.size === 0) updateGesture(null);
      return;
    }
    updateGesture(null);
    if (cancelled || ('revision' in gesture && isStale(gesture.revision, state))) return;
    const position = localPosition(event, containerRef.current);
    const point = layout.cellAt(view, position.x, position.y);
    switch (gesture.kind) {
      case 'stroke': {
        const { stroke, revision, command } = gesture;
        if (command == null) return;
        const symbols =
          stroke.tool === 'text'
            ? [
                isSingleEmoji(stroke.badge) ? stroke.badge : '',
                isSymbol(stroke.text) ? stroke.text : '',
              ].filter((symbol) => symbol !== '')
            : [];
        dispatch({ type: 'edit', edit: { type: 'commitStroke', revision, command, symbols } });
        return;
      }
      case 'rect': {
        const next = rectSelection(map, gesture.from, point);
        dispatch({
          type: 'setSelection',
          selection: combineSelection(selection, next, gesture.mode),
        });
        return;
      }
      case 'move': {
        const { source, revision, from, result } = moveTo(map, gesture, point);
        const selection =
          source === 'selection' || sameCell(point, from) ? result.selection : undefined;
        dispatch({
          type: 'edit',
          edit: { type: 'execute', revision, command: result.command, selection },
        });
        return;
      }
    }
  };

  const handleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (tool !== 'select' || event.detail < 2) return;
    const position = localPosition(event, containerRef.current);
    const point = layout.cellAt(view, position.x, position.y);
    const similar = selectSimilar(map, state.layer, point, event.detail === 2);
    const mode = effectiveSelectionMode(state, eventModifiers(event));
    dispatch({
      type: 'setSelection',
      selection: mode === 'replace' ? similar : combineSelection(selection, similar, mode),
    });
  };

  const cursor = (() => {
    if (gesture?.kind === 'pan' || gesture?.kind === 'move') return 'cursor-grabbing';
    if (panning || tool === 'pan') return 'cursor-grab';
    if (tool === 'move') return hoverGrabbable ? 'cursor-grab' : 'cursor-default';
    if (tool === 'select' && hoverInSelection) return 'cursor-grab';
    return 'cursor-crosshair';
  })();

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
      onClick={handleClick}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={contentRef} className="pointer-events-none absolute inset-0" />
      <canvas ref={overlayRef} className="pointer-events-none absolute inset-0" />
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

const eventModifiers = (event: ReactMouseEvent): Modifiers => ({
  shift: event.shiftKey,
  alt: event.altKey,
  ctrl: event.ctrlKey || event.metaKey,
});

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

const localPosition = (event: { clientX: number; clientY: number }, element: Element | null) => {
  const rect = element?.getBoundingClientRect();
  return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
};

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

const prepareCanvas = (
  canvas: HTMLCanvasElement | null,
  size: Size | null,
): CanvasRenderingContext2D | null => {
  const ctx = canvas?.getContext('2d');
  if (canvas == null || ctx == null || size == null) return null;
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(size.width * ratio);
  const height = Math.round(size.height * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return ctx;
};
