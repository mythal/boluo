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
import { ChangeSet, type CommandKind, applyChanges, applyCommand } from '../command';
import { line } from '../geometry';
import {
  type GridMap,
  type LayerId,
  type Point,
  cellKey,
  getVisibleCell,
  isInside,
  parseCellKey,
} from '../model';
import { type CellPatch, brushFootprint, moveSelection, patchCell } from '../operations';
import {
  type Selection,
  type SelectionMode,
  combineSelection,
  rectSelection,
  selectSimilar,
} from '../selection';
import { autoIncrement, normalizeCellText } from '../text';
import { type Layout, layoutFor } from './layout';
import { drawContent, drawOverlay } from './render';
import {
  type EditorAction,
  type EditorState,
  type Modifiers,
  type View,
  effectiveEraseScope,
  effectivePaintTarget,
  effectiveSelectionMode,
  erasedLayers,
  fitView,
  zoomView,
} from './state';
import { type TwemojiCache } from './twemoji';

/** What a stroke writes into each cell it passes. */
type Stroke =
  | { readonly tool: 'brush'; readonly patch: CellPatch }
  | { readonly tool: 'eraser'; readonly layers: readonly LayerId[] }
  /** `text` advances with `++` auto-increment as cells are placed. */
  | { readonly tool: 'text'; text: string };

const STROKE_COMMANDS: Record<Stroke['tool'], CommandKind> = {
  brush: 'paint',
  eraser: 'erase',
  text: 'text',
};

/** The pointer interaction in progress. Mutable, so it lives in a ref. */
type Gesture =
  | { readonly kind: 'stroke'; readonly stroke: Stroke; readonly changes: ChangeSet; last: Point }
  | { readonly kind: 'rect'; readonly from: Point; readonly mode: SelectionMode }
  | { readonly kind: 'move'; readonly from: Point; readonly copy: boolean }
  | { readonly kind: 'pan'; readonly start: Point; readonly view: View }
  | { readonly kind: 'pinch'; readonly distance: number; readonly mid: Point; readonly view: View };

/** What the gesture in progress shows, before it is committed. */
type GestureView =
  | { readonly kind: 'idle' }
  | { readonly kind: 'pan' }
  | { readonly kind: 'stroke'; readonly preview: GridMap }
  | { readonly kind: 'rect'; readonly rect: Selection }
  | { readonly kind: 'move'; readonly preview: GridMap; readonly selection: Selection };

const IDLE: GestureView = { kind: 'idle' };

interface Size {
  readonly width: number;
  readonly height: number;
}

interface Props {
  state: EditorState;
  dispatch: Dispatch<EditorAction>;
  /** Space is held: any tool pans. */
  panning: boolean;
  emoji: TwemojiCache;
  /** The map cell under the pointer. */
  hover: Point | null;
  onHover: (cell: Point | null) => void;
  /** Shown next to the selection while the select or move tool is active. */
  selectionActions: ReactNode;
}

export const MapCanvas: FC<Props> = ({
  state,
  dispatch,
  panning,
  emoji,
  hover,
  onHover,
  selectionActions,
}) => {
  const { map, view, tool, selection } = state;
  const layout = layoutFor(map);
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const [size, setSize] = useState<Size | null>(null);
  const [gestureView, setGestureView] = useState<GestureView>(IDLE);
  const emojiVersion = useSyncExternalStore(emoji.subscribe, emoji.getVersion);

  const fitInitially = useEffectEvent((size: Size) => {
    dispatch({ type: 'setView', view: fitView(map, size.width, size.height) });
  });
  useEffect(() => {
    const container = containerRef.current;
    if (container == null) return;
    let fitted = false;
    const observer = new ResizeObserver(([entry]) => {
      if (entry == null) return;
      const measured = {
        width: Math.floor(entry.contentRect.width),
        height: Math.floor(entry.contentRect.height),
      };
      setSize(measured);
      if (!fitted) {
        fitted = true;
        fitInitially(measured);
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const displayMap = 'preview' in gestureView ? gestureView.preview : map;

  // Canvas drawing is imperative, so it is synchronized with state in effects.
  useEffect(() => {
    const ctx = prepareCanvas(contentRef.current, size);
    if (ctx == null || size == null) return;
    drawContent(ctx, layout, displayMap, view, size.width, size.height, emoji);
  }, [layout, displayMap, view, size, emoji, emojiVersion]);

  const hoverCells = useMemo((): Point[] => {
    if (hover == null || panning || gestureView.kind === 'rect') return [];
    switch (tool) {
      case 'brush':
      case 'eraser':
        return brushFootprint(map, hover, state.brushSize);
      case 'pan':
      case 'move':
        return [];
      default:
        return [hover];
    }
  }, [hover, panning, gestureView.kind, map, tool, state.brushSize]);

  useEffect(() => {
    const ctx = prepareCanvas(overlayRef.current, size);
    if (ctx == null || size == null) return;
    drawOverlay(ctx, layout, view, size.width, size.height, {
      selection: gestureView.kind === 'move' ? gestureView.selection : selection,
      hover: hoverCells,
      rect: gestureView.kind === 'rect' ? gestureView.rect : null,
    });
  }, [layout, view, size, selection, hoverCells, gestureView]);

  const actionsAnchor = useMemo(
    () =>
      gestureView.kind === 'idle' && (tool === 'select' || tool === 'move')
        ? selectionRect(layout, view, selection)
        : null,
    [gestureView.kind, tool, layout, view, selection],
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

  const updateHover = (point: Point | null) => {
    const cell = point != null && isInside(map, point.x, point.y) ? point : null;
    if (hover?.x !== cell?.x || hover?.y !== cell?.y) onHover(cell);
  };

  const paint = (gesture: Extract<Gesture, { kind: 'stroke' }>, points: readonly Point[]) => {
    const { stroke, changes } = gesture;
    const allowed = (point: Point) =>
      isInside(map, point.x, point.y) &&
      (selection.size === 0 || selection.has(cellKey(point.x, point.y)));
    const cells =
      stroke.tool === 'text'
        ? points
        : points.flatMap((center) => brushFootprint(map, center, state.brushSize));
    for (const { x, y } of cells.filter(allowed)) {
      switch (stroke.tool) {
        case 'brush':
          changes.set(state.layer, x, y, patchCell(changes.get(state.layer, x, y), stroke.patch));
          break;
        case 'eraser':
          for (const layer of stroke.layers) changes.set(layer, x, y, null);
          break;
        case 'text': {
          if (stroke.text === '') break;
          const increment = autoIncrement(stroke.text);
          const text = normalizeCellText(increment?.text ?? stroke.text);
          if (increment != null) stroke.text = increment.next;
          changes.set(state.layer, x, y, patchCell(changes.get(state.layer, x, y), { text }));
          break;
        }
      }
    }
    setGestureView({ kind: 'stroke', preview: applyChanges(map, changes.changes()) });
  };

  const startStroke = (mods: Modifiers): Stroke | null => {
    switch (tool) {
      case 'brush': {
        const target = effectivePaintTarget(state, mods);
        return { tool, patch: { [target]: state.colors[target] } };
      }
      case 'eraser':
        return { tool, layers: erasedLayers(effectiveEraseScope(state, mods), state.layer) };
      case 'text':
        return { tool, text: state.text };
      default:
        return null;
    }
  };

  const startPinch = () => {
    const [a, b] = [...pointersRef.current.values()];
    if (a == null || b == null) return;
    gestureRef.current = {
      kind: 'pinch',
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      mid: midpoint(a, b),
      view,
    };
    setGestureView(IDLE);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    containerRef.current?.focus({ preventScroll: true });
    const position = localPosition(event, containerRef.current);
    pointersRef.current.set(event.pointerId, position);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointersRef.current.size === 2) {
      // A second finger turns any gesture into pinch zoom; the unfinished edit is dropped.
      startPinch();
      return;
    }
    if (pointersRef.current.size > 2) return;
    if (panning || tool === 'pan' || event.button === 1) {
      gestureRef.current = { kind: 'pan', start: position, view };
      setGestureView({ kind: 'pan' });
      return;
    }
    if (event.button !== 0) return;
    const point = layout.cellAt(view, position.x, position.y);
    const mods = eventModifiers(event);
    const stroke = startStroke(mods);
    if (stroke != null) {
      const gesture = { kind: 'stroke', stroke, changes: new ChangeSet(map), last: point } as const;
      gestureRef.current = gesture;
      paint(gesture, [point]);
      return;
    }
    switch (tool) {
      case 'select': {
        const mode = effectiveSelectionMode(state, mods);
        // Dragging inside the selection moves it (Ctrl copies), unless adding to or editing it.
        const movable = !mods.shift && (mods.ctrl || mode === 'replace');
        if (movable && selection.has(cellKey(point.x, point.y))) {
          gestureRef.current = { kind: 'move', from: point, copy: mods.ctrl };
        } else {
          gestureRef.current = { kind: 'rect', from: point, mode };
          setGestureView({ kind: 'rect', rect: rectSelection(map, point, point) });
        }
        return;
      }
      case 'move':
        if (selection.size > 0) {
          gestureRef.current = { kind: 'move', from: point, copy: mods.ctrl };
        }
        return;
      case 'picker': {
        const cell = getVisibleCell(map, point.x, point.y);
        if (cell == null) return;
        if (cell.text !== '') dispatch({ type: 'setText', text: cell.text });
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
    const point = layout.cellAt(view, position.x, position.y);
    updateHover(point);
    const gesture = gestureRef.current;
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
        if (point.x === gesture.last.x && point.y === gesture.last.y) return;
        // The text brush places only where the pointer goes; other brushes fill the gaps.
        const points =
          gesture.stroke.tool === 'text' ? [point] : line(map.grid, gesture.last, point).slice(1);
        gesture.last = point;
        paint(gesture, points);
        return;
      }
      case 'rect':
        setGestureView({ kind: 'rect', rect: rectSelection(map, gesture.from, point) });
        return;
      case 'move': {
        const moved = moveSelection(map, state.layer, selection, gesture.from, point, gesture.copy);
        setGestureView({
          kind: 'move',
          preview: moved.command == null ? map : applyCommand(map, moved.command),
          selection: moved.selection,
        });
        return;
      }
    }
  };

  const finishGesture = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    pointersRef.current.delete(event.pointerId);
    const gesture = gestureRef.current;
    if (gesture == null) return;
    if (gesture.kind === 'pinch') {
      // Wait for every finger to lift before starting anything else.
      if (pointersRef.current.size === 0) gestureRef.current = null;
      return;
    }
    gestureRef.current = null;
    setGestureView(IDLE);
    if (cancelled) return;
    const position = localPosition(event, containerRef.current);
    const point = layout.cellAt(view, position.x, position.y);
    switch (gesture.kind) {
      case 'stroke': {
        const { stroke, changes } = gesture;
        dispatch({ type: 'execute', command: changes.toCommand(STROKE_COMMANDS[stroke.tool]) });
        if (stroke.tool === 'text' && stroke.text !== state.text) {
          dispatch({ type: 'setText', text: stroke.text });
        }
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
        const moved = moveSelection(map, state.layer, selection, gesture.from, point, gesture.copy);
        dispatch({ type: 'execute', ...moved });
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
    // Double-click replaces the single-cell selection the first click made.
    dispatch({
      type: 'setSelection',
      selection: mode === 'replace' ? similar : combineSelection(selection, similar, mode),
    });
  };

  const cursor =
    gestureView.kind === 'pan'
      ? 'cursor-grabbing'
      : panning || tool === 'pan'
        ? 'cursor-grab'
        : tool === 'move'
          ? 'cursor-move'
          : 'cursor-crosshair';

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      className={clsx('relative h-full w-full touch-none overflow-hidden outline-none', cursor)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(event) => finishGesture(event, false)}
      onPointerCancel={(event) => finishGesture(event, true)}
      onPointerLeave={() => updateHover(null)}
      onClick={handleClick}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={contentRef} className="pointer-events-none absolute inset-0" />
      <canvas ref={overlayRef} className="pointer-events-none absolute inset-0" />
      {actionsAnchor != null && (
        <div
          ref={setFloating}
          style={floatingStyles}
          // Keep clicks on the actions from starting a gesture on the map.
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

/** Modifier keys held during a pointer event. They flip the tool options while held. */
const eventModifiers = (event: ReactMouseEvent): Modifiers => ({
  shift: event.shiftKey,
  ctrl: event.ctrlKey || event.metaKey,
});

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

const localPosition = (event: { clientX: number; clientY: number }, element: Element | null) => {
  const rect = element?.getBoundingClientRect();
  return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
};

/** The bounding box of the selection on screen, relative to the canvas. */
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

/** Match the canvas backing store to its CSS size and the device pixel ratio. */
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
