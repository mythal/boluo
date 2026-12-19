import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useIntl } from 'react-intl';
import { type Color, type GridMap, type Point, isInside } from '../model';
import { localPosition, prepareCanvas } from './canvas';
import {
  DEFAULT_LASER_COLOR,
  type LaserMeasurements,
  type LaserMode,
  type LaserPreview,
  type LaserShapeOptions,
  type LaserStroke,
  LaserTracker,
  MAX_LASER_POINTS,
  type PeerCursorAnchor,
  type PeerLaser,
  appendLaserPoint,
  drawLasers,
  isLaserNearBudget,
  laserStepFor,
  screenToMapPoint,
  simplifyLaserPoints,
} from './laser';
import {
  LASER_MAP_VIEW,
  type LaserAnchorKind,
  type LaserEndpoints,
  snapLaserAnchor,
} from './laserCoverage';
import { type Layout, type Size } from './layout';
import { type PeerCursor } from './render';
import { type RulerLayout, isInsideRulers, rulerBottom, rulerRight } from './rulers';
import { type Tool, type View } from './state';

type DraftLaser = { readonly pointerId: number } & (
  | { readonly kind: 'freehand'; id: number; points: readonly Point[]; splitReadyAt: number | null }
  | {
      readonly kind: 'shape';
      readonly anchor: LaserAnchorKind;
      mark: LaserShapeOptions & { id: number; points: LaserEndpoints };
    }
);

const LASER_CLEAR_DELAY_MS = 200;
/** Slightly longer than AwarenessPublisher's 100ms throttle so the prior segment flushes before splitting. */
const LASER_SPLIT_FLUSH_MS = 110;
/** Margin outside the map edge (in cells) where border vertices still show a snap preview. */
const LASER_PREVIEW_MARGIN = 0.5;

interface UseLaserOverlayOptions {
  readonly laserRef: RefObject<HTMLCanvasElement | null>;
  readonly map: GridMap;
  readonly layout: Layout;
  readonly view: View;
  readonly viewRef: RefObject<View>;
  readonly size: Size | null;
  readonly sizeRef: RefObject<Size | null>;
  readonly containerRef: RefObject<HTMLDivElement | null>;
  readonly axesLayout: RulerLayout | null;
  readonly visiblePeers: readonly PeerCursor[];
  readonly peerLasers: readonly PeerLaser[];
  readonly laserColor?: Color;
  readonly onLaserChange: ((stroke: LaserStroke | null, immediate?: boolean) => void) | undefined;
  readonly activeTool: Tool;
  readonly laserHeld: boolean;
  readonly laserMode: LaserMode;
  readonly laserConeAngle: number;
  readonly gestureActive: boolean;
  readonly gestureRef: RefObject<unknown>;
  readonly pointerPositionRef: RefObject<Point | null>;
}

export const useLaserOverlay = ({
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
  laserColor = DEFAULT_LASER_COLOR,
  onLaserChange,
  activeTool,
  laserHeld,
  laserMode,
  laserConeAngle,
  gestureActive,
  gestureRef,
  pointerPositionRef,
}: UseLaserOverlayOptions) => {
  const intl = useIntl();
  const { grid, width, height } = map;
  const laserMap = useMemo(() => ({ grid, width, height }), [grid, width, height]);
  const [laserTracker] = useState(() => new LaserTracker());
  const draftLaserRef = useRef<DraftLaser | null>(null);
  const nextLaserIdRef = useRef(0);
  const laserRafRef = useRef<number | null>(null);
  const clearLaserTimerRef = useRef<number | null>(null);
  const laserHasContentRef = useRef(false);
  const peerCursorsRef = useRef<readonly PeerCursorAnchor[]>([]);
  const distanceLabel = (count: number) =>
    intl.formatMessage(
      { defaultMessage: '{count, plural, one {# cell} other {# cells}}' },
      { count },
    );
  const laserMeasurementsRef = useRef<LaserMeasurements>({ map: laserMap, distanceLabel });
  const laserPreviewRef = useRef<LaserPreview | null>(null);

  const drawLaserFrame = useCallback(
    (now: number): boolean => {
      const currentSize = sizeRef.current;
      if (currentSize == null) return false;
      const frame = laserTracker.snapshot(now);
      const hasActive = frame.lines.length > 0 || frame.pings.length > 0 || frame.shapes.length > 0;
      const hasAnything = hasActive || laserPreviewRef.current != null;
      if (!hasAnything && !laserHasContentRef.current) return false;
      const ctx = prepareCanvas(laserRef.current, currentSize);
      if (ctx == null) return false;
      drawLasers(
        ctx,
        viewRef.current,
        currentSize.width,
        currentSize.height,
        frame,
        peerCursorsRef.current,
        laserMeasurementsRef.current,
        laserPreviewRef.current,
      );
      laserHasContentRef.current = hasAnything;
      return hasActive;
    },
    [laserRef, laserTracker, sizeRef, viewRef],
  );

  const scheduleLaser = useCallback(() => {
    const step = () => {
      laserRafRef.current = drawLaserFrame(Date.now()) ? window.requestAnimationFrame(step) : null;
    };
    laserRafRef.current = window.requestAnimationFrame(step);
  }, [drawLaserFrame]);

  const startLaserLoop = useCallback(() => {
    if (laserRafRef.current == null && drawLaserFrame(Date.now())) {
      scheduleLaser();
    }
  }, [drawLaserFrame, scheduleLaser]);

  const syncPeerLasers = useEffectEvent((incoming: readonly PeerLaser[]) => {
    laserTracker.reconcilePeers(incoming, Date.now());
    startLaserLoop();
  });
  useEffect(() => {
    syncPeerLasers(peerLasers);
  }, [peerLasers]);

  const peerCursorAnchors = useMemo((): readonly PeerCursorAnchor[] => {
    const left = axesLayout == null ? 0 : rulerRight(axesLayout);
    const top = axesLayout == null ? 0 : rulerBottom(axesLayout);
    return visiblePeers.flatMap((peer) => {
      if (peer.label === '') return [];
      const corners = layout.corners(view, peer);
      const maxX = Math.max(...corners.map(({ x }) => x));
      const maxY = Math.max(...corners.map(({ y }) => y));
      if (maxX <= left || maxY <= top) return [];
      return [{ id: peer.id, center: layout.center(view, peer) }];
    });
  }, [visiblePeers, layout, view, axesLayout]);

  const laserPreviewAt = (position: Point | null): LaserPreview | null => {
    if (
      position == null ||
      gestureRef.current != null ||
      activeTool !== 'laser' ||
      laserHeld ||
      laserMode === 'freehand' ||
      isInsideRulers(axesLayout, position.x, position.y)
    ) {
      return null;
    }
    const draft = draftLaserRef.current;
    if (draft != null && (draft.kind !== 'shape' || draft.mark.mode === 'ruler')) return null;
    const mapPoint = screenToMapPoint(viewRef.current, position);
    const anchorKind: LaserAnchorKind | undefined =
      draft?.kind === 'shape' ? draft.anchor : laserMode === 'ruler' ? 'center' : undefined;
    const { point } = snapLaserAnchor(layout, map, mapPoint, anchorKind);
    if (draft == null) {
      const cell = layout.cellAt(LASER_MAP_VIEW, mapPoint.x, mapPoint.y);
      if (
        !isInside(map, cell.x, cell.y) &&
        Math.hypot(point.x - mapPoint.x, point.y - mapPoint.y) > LASER_PREVIEW_MARGIN
      ) {
        return null;
      }
    }
    return { point, color: laserColor };
  };

  const syncLaserPreview = (position: Point | null) => {
    const next = laserPreviewAt(position);
    const prev = laserPreviewRef.current;
    if (
      prev?.point.x === next?.point.x &&
      prev?.point.y === next?.point.y &&
      prev?.color === next?.color
    ) {
      return;
    }
    laserPreviewRef.current = next;
    if (laserRafRef.current == null) drawLaserFrame(Date.now());
  };

  const redrawLasersOnView = useEffectEvent((nextPeerCursors: readonly PeerCursorAnchor[]) => {
    peerCursorsRef.current = nextPeerCursors;
    laserMeasurementsRef.current = { map: laserMap, distanceLabel };
    laserPreviewRef.current = laserPreviewAt(pointerPositionRef.current);
    // Draw synchronously so lasers stay in step with the content canvas while panning.
    if (drawLaserFrame(Date.now()) && laserRafRef.current == null) {
      scheduleLaser();
    }
  });
  useLayoutEffect(() => {
    redrawLasersOnView(peerCursorAnchors);
  }, [
    view,
    size,
    peerCursorAnchors,
    laserMap,
    intl,
    activeTool,
    laserHeld,
    laserMode,
    laserColor,
    axesLayout,
    gestureActive,
  ]);

  useEffect(
    () => () => {
      if (laserRafRef.current != null) window.cancelAnimationFrame(laserRafRef.current);
      if (clearLaserTimerRef.current != null) window.clearTimeout(clearLaserTimerRef.current);
    },
    [],
  );

  const laserAnchorAt = (position: Point, kind?: LaserAnchorKind) =>
    snapLaserAnchor(layout, map, screenToMapPoint(viewRef.current, position), kind);

  const publishLaserStroke = (stroke: LaserStroke, now: number, immediate = false) => {
    laserTracker.upsert('self', stroke, laserColor, now);
    startLaserLoop();
    onLaserChange?.(stroke, immediate);
  };

  const startDraftLaser = (pointerId: number, position: Point) => {
    if (isInsideRulers(axesLayout, position.x, position.y)) return;
    if (clearLaserTimerRef.current != null) {
      window.clearTimeout(clearLaserTimerRef.current);
      clearLaserTimerRef.current = null;
    }
    const id = ++nextLaserIdRef.current;
    const mode = laserHeld ? 'freehand' : laserMode;
    if (mode === 'freehand') {
      const points = [screenToMapPoint(viewRef.current, position)];
      draftLaserRef.current = { kind: 'freehand', id, pointerId, points, splitReadyAt: null };
      publishLaserStroke({ id, points, done: false }, Date.now());
    } else {
      const options: LaserShapeOptions =
        mode === 'cone' ? { mode, angle: laserConeAngle } : { mode };
      const { point, kind: anchor } = laserAnchorAt(
        position,
        mode === 'ruler' ? 'center' : undefined,
      );
      const mark = { ...options, id, points: [point, point] as const };
      draftLaserRef.current = { kind: 'shape', pointerId, anchor, mark };
      laserPreviewRef.current = laserPreviewAt(position);
      publishLaserStroke({ ...mark, done: false }, Date.now());
    }
  };

  const moveDraftLaser = (event: ReactPointerEvent<HTMLDivElement>, position: Point): boolean => {
    const draftLaser = draftLaserRef.current;
    if (draftLaser?.pointerId !== event.pointerId) return false;
    const activeView = viewRef.current;
    if (draftLaser.kind === 'shape') {
      const {
        points: [start, end],
      } = draftLaser.mark;
      const tip = laserAnchorAt(position, draftLaser.anchor).point;
      if (Math.hypot(end.x - tip.x, end.y - tip.y) > 1e-9) {
        draftLaser.mark = { ...draftLaser.mark, points: [start, tip] };
        publishLaserStroke({ ...draftLaser.mark, done: false }, Date.now());
      }
      return true;
    }
    const coalesced = event.nativeEvent.getCoalescedEvents?.();
    const samples = coalesced != null && coalesced.length > 0 ? coalesced : [event.nativeEvent];
    const step = laserStepFor(activeView.cellSize);
    const epsilon = Math.max(0.04, 2 / Math.max(1, activeView.cellSize));
    const now = Date.now();
    let changed = false;

    const splitAt = (nextPoint: Point) => {
      const anchor = draftLaser.points.at(-1)!;
      if (Math.hypot(nextPoint.x - anchor.x, nextPoint.y - anchor.y) < step) return false;
      const prevStroke: LaserStroke = {
        id: draftLaser.id,
        points: draftLaser.points,
        done: false,
      };
      laserTracker.upsert('self', prevStroke, laserColor, now);
      onLaserChange?.(prevStroke, true);
      draftLaser.id = ++nextLaserIdRef.current;
      draftLaser.points = [anchor, nextPoint];
      draftLaser.splitReadyAt = null;
      return true;
    };

    for (const sample of samples) {
      const samplePos = localPosition(sample, containerRef.current);
      const mapPoint = screenToMapPoint(activeView, samplePos);
      if (draftLaser.splitReadyAt != null && now >= draftLaser.splitReadyAt) {
        if (splitAt(mapPoint)) changed = true;
        continue;
      }
      let nextPoints = appendLaserPoint(draftLaser.points, mapPoint, step);
      if (nextPoints === draftLaser.points && draftLaser.points.length >= MAX_LASER_POINTS) {
        const simplified = simplifyLaserPoints(draftLaser.points, epsilon);
        if (simplified.length < MAX_LASER_POINTS - 5) {
          draftLaser.points = simplified;
          nextPoints = appendLaserPoint(simplified, mapPoint, step);
        } else {
          if (splitAt(mapPoint)) changed = true;
          continue;
        }
      }
      if (nextPoints !== draftLaser.points) {
        draftLaser.points = nextPoints;
        changed = true;
      }
    }

    if (changed) {
      const currentStroke: LaserStroke = {
        id: draftLaser.id,
        points: draftLaser.points,
        done: false,
      };
      if (draftLaser.splitReadyAt == null && isLaserNearBudget(currentStroke)) {
        const simplified = simplifyLaserPoints(draftLaser.points, epsilon);
        const compacted: LaserStroke = { id: draftLaser.id, points: simplified, done: false };
        if (!isLaserNearBudget(compacted)) {
          draftLaser.points = simplified;
        } else {
          draftLaser.splitReadyAt = now + LASER_SPLIT_FLUSH_MS;
        }
      }
      publishLaserStroke({ id: draftLaser.id, points: draftLaser.points, done: false }, now);
    }
    return true;
  };

  const finishDraftLaser = (position: Point | null) => {
    const draft = draftLaserRef.current;
    if (draft == null) return;
    draftLaserRef.current = null;
    const activeView = viewRef.current;
    const stroke: LaserStroke =
      draft.kind === 'freehand'
        ? {
            id: draft.id,
            points:
              position == null
                ? draft.points
                : appendLaserPoint(
                    draft.points,
                    screenToMapPoint(activeView, position),
                    laserStepFor(activeView.cellSize),
                  ),
            done: true,
          }
        : {
            ...draft.mark,
            points:
              position == null
                ? draft.mark.points
                : ([draft.mark.points[0], laserAnchorAt(position, draft.anchor).point] as const),
            done: true,
          };
    laserPreviewRef.current = laserPreviewAt(pointerPositionRef.current);
    publishLaserStroke(stroke, Date.now(), true);
    if (clearLaserTimerRef.current != null) window.clearTimeout(clearLaserTimerRef.current);
    clearLaserTimerRef.current = window.setTimeout(() => {
      clearLaserTimerRef.current = null;
      onLaserChange?.(null);
    }, LASER_CLEAR_DELAY_MS);
  };

  const finishDraftLaserForPointer = (pointerId: number, position: Point | null): boolean => {
    if (draftLaserRef.current?.pointerId !== pointerId) return false;
    finishDraftLaser(position);
    return true;
  };

  return {
    drawLaserFrame,
    startLaserLoop,
    syncLaserPreview,
    startDraftLaser,
    moveDraftLaser,
    finishDraftLaser,
    finishDraftLaserForPointer,
  } as const;
};
