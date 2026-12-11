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
import { line } from '../geometry';
import {
  type GridMap,
  type Layer,
  type LayerId,
  type Point,
  type Cell,
  type CellKey,
  cellEquals,
  cellKey,
  getCell,
  getVisibleCell,
  isInside,
  parseCellKey,
  topmostLayerAt,
} from '../model';
import { type MoveResult, brushFootprint, moveSelection } from '../operations';
import {
  type Selection,
  type SelectionMode,
  combineSelection,
  rectSelection,
  selectSimilar,
} from '../selection';
import { isSymbol } from '../presets';
import { isSingleEmoji, normalizeBadge, normalizeText } from '../text';
import { type Layout, type Size, layoutFor } from './layout';
import { uiMessages } from './messages';
import { type OverlayRulers, type PeerCursor, drawContent, drawOverlay } from './render';
import {
  RULER_WIDTH,
  type RulerAnchor,
  computeRulerAnchor,
  computeRulerLayout,
  isInsideRulers,
} from './rulers';
import { type StrokeTrace, type Stroke, startTrace, strokeCommand, traceStroke } from './stroke';
import {
  type EditorAction,
  type EditorState,
  type Modifiers,
  type SafeInsets,
  type View,
  effectivePaintTarget,
  effectiveSelectionMode,
  visibleLayers,
  zoomView,
} from './state';
import { type TwemojiCache } from './twemoji';

interface StrokeGesture {
  readonly kind: 'stroke';
  readonly trace: StrokeTrace;
  readonly selection: Selection;
  readonly last: Point;
}

interface MoveGesture extends Grab {
  readonly kind: 'move';
  readonly grabbed: ReadonlyMap<CellKey, Cell | null>;
  readonly from: Point;
  readonly to: Point;
  readonly copy: boolean;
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

const moveResult = (map: GridMap, { layer, selection, from, to, copy }: MoveGesture): MoveResult =>
  moveSelection(map, layer, selection, from, to, copy);

const stillGrabbed = (map: GridMap, { layer, grabbed }: MoveGesture): boolean =>
  [...grabbed].every(([key, cell]) => {
    const { x, y } = parseCellKey(key);
    return cellEquals(getCell(map, layer, x, y), cell);
  });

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
  rulerInsets: SafeInsets;
  onMoveCancelled: () => void;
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
  rulerInsets,
  onMoveCancelled,
  onMeasured,
  onFocusEditor,
  onFocusText,
  selectionActions,
}) => {
  const intl = useIntl();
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
    gestureSnapshot?.kind === 'move' && !stillGrabbed(map, gestureSnapshot)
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

  const moveGesture = gesture?.kind === 'move' ? gesture : null;
  const move = useMemo(
    () => (moveGesture == null ? null : moveResult(map, moveGesture)),
    [map, moveGesture],
  );
  const trace = gesture?.kind === 'stroke' ? gesture.trace : null;
  const displayMap = useMemo(() => {
    const preview = trace != null ? strokeCommand(map, trace) : (move?.command ?? null);
    return preview == null ? map : applyCommand(map, preview);
  }, [map, trace, move]);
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
  useEffect(() => {
    const ctx = prepareCanvas(overlayRef.current, size);
    if (ctx == null || size == null) return;
    drawOverlay(ctx, layout, view, size.width, size.height, {
      selection: displayedSelection,
      hover: hoverCells,
      rect: selectionOutline,
      peers: visiblePeers,
      rulers: overlayRulers,
    });
  }, [
    layout,
    view,
    size,
    displayedSelection,
    hoverCells,
    selectionOutline,
    visiblePeers,
    overlayRulers,
  ]);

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

  const [overRuler, setOverRuler] = useState(false);
  const pointerPositionRef = useRef<Point | null>(null);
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
  };
  const rehover = useEffectEvent(() => hoverAt(pointerPositionRef.current));
  useEffect(() => rehover(), [view, axesLayout]);

  const extendStroke = (gesture: StrokeGesture, points: readonly Point[], last: Point) => {
    const { trace, selection } = gesture;
    const { stroke } = trace;
    const allowed = (point: Point) =>
      isInside(map, point.x, point.y) &&
      (selection.size === 0 || selection.has(cellKey(point.x, point.y)));
    const cells =
      stroke.tool === 'text'
        ? points
        : points.flatMap((center) => brushFootprint(map, center, stroke.brushSize));
    updateGesture({ ...gesture, last, trace: traceStroke(map, trace, cells.filter(allowed)) });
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
    const grabbed = new Map(
      [...grab.selection].map((key) => {
        const { x, y } = parseCellKey(key);
        return [key, getCell(map, grab.layer, x, y)] as const;
      }),
    );
    updateGesture({ kind: 'move', grabbed, from, to: from, copy, ...grab });
  };

  const cancelStaleMove = useEffectEvent(() => {
    const current = gestureRef.current;
    if (current?.kind !== 'move' || stillGrabbed(map, current)) return;
    updateGesture(null);
    onMoveCancelled();
  });
  useEffect(() => cancelStaleMove(), [map]);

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
    const point = cellAtPointer(position);
    if (point == null) return;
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
        trace: startTrace(stroke, state.layer),
        selection,
        last: point,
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
        const point = cellAtPointer(position);
        if (point == null || sameCell(point, gesture.last)) return;
        // The text brush places only where the pointer goes; other brushes fill the gaps.
        const points =
          gesture.trace.stroke.tool === 'text'
            ? [point]
            : line(map.grid, gesture.last, point).slice(1);
        extendStroke(gesture, points, point);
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
        if (point != null && !sameCell(point, gesture.to)) updateGesture({ ...gesture, to: point });
        return;
      }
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
    if (cancelled) return;
    const position = localPosition(event, containerRef.current);
    const point = cellAtPointer(position);
    switch (gesture.kind) {
      case 'stroke': {
        const { trace } = gesture;
        const { stroke } = trace;
        const symbols =
          stroke.tool === 'text'
            ? [
                isSingleEmoji(stroke.badge) ? stroke.badge : '',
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
        if (!stillGrabbed(map, gesture)) {
          onMoveCancelled();
          return;
        }
        const destination = point ?? gesture.to;
        const result = moveResult(map, { ...gesture, to: destination });
        const selection =
          gesture.source === 'selection' || sameCell(destination, gesture.from)
            ? result.selection
            : undefined;
        dispatch({
          type: 'edit',
          edit: {
            type: 'execute',
            revision: state.mapRevision,
            command: result.command,
            selection,
          },
        });
        return;
      }
    }
  };

  const handleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (tool !== 'select' || event.detail < 2) return;
    const point = cellAtPointer(localPosition(event, containerRef.current));
    if (point == null) return;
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
    if (overRuler) return 'cursor-default';
    if (tool === 'move') return hoverGrabbable ? 'cursor-grab' : 'cursor-default';
    if (tool === 'select' && hoverInSelection) return 'cursor-grab';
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
      {cornerAnchor != null && (
        <RulerCornerButton
          anchor={cornerAnchor}
          axesShown={axesShown}
          label={coordinatesLabel}
          interactive={!panning && !gestureActive}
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
  readonly anchor: RulerAnchor;
  readonly axesShown: boolean;
  readonly label: string;
  readonly interactive: boolean;
  readonly onHoverClear: () => void;
  readonly onToggle: () => void;
  readonly onFocusEditor: () => void;
}

const RulerCornerButton: FC<RulerCornerButtonProps> = ({
  anchor,
  axesShown,
  label,
  interactive,
  onHoverClear,
  onToggle,
  onFocusEditor,
}) => {
  const inset = axesShown ? 1 : 0;
  return (
    <div
      className="pointer-events-none absolute overflow-hidden"
      style={{ left: anchor.clipLeft, top: anchor.clipTop, right: 0, bottom: 0 }}
    >
      <button
        type="button"
        aria-label={label}
        title={label}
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
          width: RULER_WIDTH - inset * 2,
          height: anchor.headerHeight - inset * 2,
        }}
        onPointerEnter={onHoverClear}
        onPointerDown={(event) => {
          if (event.button === 0) event.stopPropagation();
        }}
        onPointerMove={(event) => event.stopPropagation()}
        onPointerUp={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
          if (event.detail > 0) onFocusEditor();
        }}
      >
        <Icon icon={Rulers} noStrut className="h-4 w-4" />
      </button>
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
