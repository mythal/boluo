import { clamp } from '@boluo/utils/number';
import { distanceToSegment } from '../geometry';
import { type Color, type Point } from '../model';
import { tracePolygon } from './canvas';
import { labelTextOn, readableOn } from './halo';
import {
  type LaserEndpoints,
  type LaserMap,
  DEFAULT_CONE_ANGLE,
  LASER_MAP_VIEW,
  MAX_CONE_ANGLE,
  MIN_CONE_ANGLE,
  coneHalfAngle,
  laserCoverage,
} from './laserCoverage';
import { FONT_FAMILY, type Pixel, layoutFor } from './layout';
import { type View } from './state';

export const LASER_HOLD_MS = 2000;
export const LASER_FADE_MS = 10_000;
export const LASER_PING_MS = 1200;
export const MAX_LASER_POINTS = 100;
/** Leaves headroom under the server's 1024-byte awareness state limit. */
export const MAX_LASER_STATE_BYTES = 960;
export const MAX_STROKES_PER_SENDER = 24;
export const MIN_LASER_STEP = 0.12;
const MIN_LASER_SCREEN_PX = 6;
const PING_MAX_DISTANCE = MIN_LASER_STEP * 0.8;
export const DEFAULT_LASER_COLOR: Color = '#dc2626';

const LASER_SPLIT_THRESHOLD = 80;
const LASER_SPLIT_BYTES = MAX_LASER_STATE_BYTES - 120;
/** Width of the soft fade-out wavefront in normalized `[0, 1]` chain arc-length units. */
const FADE_BAND = 0.35;
const MAX_FADE_SEG_FRAC = 0.03;

const QUANTIZE_SCALE = 100;
const MAX_ABS_COORD_CELLS = 10_000;
const MAX_ABS_QUANTIZED = MAX_ABS_COORD_CELLS * QUANTIZE_SCALE;

const LASER_SHAPES = ['ruler', 'cone', 'circle'] as const;
export type LaserShape = (typeof LASER_SHAPES)[number];
export const LASER_MODES = ['freehand', ...LASER_SHAPES] as const;
export type LaserMode = (typeof LASER_MODES)[number];

export type LaserShapeOptions =
  | { readonly mode: 'ruler'; readonly angle?: never }
  | { readonly mode: 'circle'; readonly angle?: never }
  | { readonly mode: 'cone'; readonly angle?: number };

const isLaserShape = (value: unknown): value is LaserShape =>
  LASER_SHAPES.some((shape) => shape === value);

type LaserShapeMark = LaserShapeOptions & { readonly points: LaserEndpoints };

type LaserMark =
  | {
      readonly mode?: undefined;
      readonly angle?: never;
      readonly points: readonly Point[];
    }
  | LaserShapeMark;

export type LaserStroke = LaserMark & {
  /** Monotonically increasing per-sender stroke id. */
  readonly id: number;
  readonly done: boolean;
};

export interface PeerLaser {
  /** Connection id of the peer, matching `PeerCursor.id`. */
  readonly id: string;
  readonly color: Color;
  readonly label: string;
  readonly stroke: LaserStroke;
}

export type LaserState = {
  readonly id: number;
  /** Quantized 0.01-cell delta-encoded map coordinates: `[x0, y0, dx1, dy1, ...]`. */
  readonly pt: number[];
  readonly done?: true;
  /** Omitted for freehand strokes. Older clients can draw the endpoints as a line. */
  readonly mode?: LaserShape;
  /** Cone opening in degrees, omitted for the default. */
  readonly angle?: number;
};

export interface VisibleLaserLine {
  readonly points: readonly Point[];
  readonly color: Color;
  /** Chain fade progress: `0` = opaque, `1` = faded out. */
  readonly fade: number;
  /** Normalized `[0, 1]` arc-length range of this stroke within its chain. */
  readonly startFrac: number;
  readonly endFrac: number;
}

export interface VisibleLaserPing {
  readonly point: Point;
  readonly color: Color;
  readonly progress: number;
}

interface VisibleLaserShape {
  readonly mark: LaserShapeMark;
  readonly color: Color;
  readonly alpha: number;
}

interface LaserLabel {
  readonly point: Point;
  readonly color: Color;
  readonly label: string;
  readonly alpha: number;
}

export interface VisibleLaserLabel extends LaserLabel {
  /** Connection id of the peer, matching `PeerCursor.id`. */
  readonly id: string;
  readonly kind: 'line' | 'ping';
  /** Shapes are drawn flat, on the surface they start from. */
  readonly surfaceAt?: Point;
}

type MeasurementLabel = Omit<LaserLabel, 'point'> & {
  readonly kind: 'measurement';
  readonly anchor: Pixel;
};

export interface PeerCursorAnchor {
  readonly id: string;
  readonly center: Pixel;
}

export interface LaserFrame {
  readonly lines: readonly VisibleLaserLine[];
  readonly pings: readonly VisibleLaserPing[];
  readonly shapes: readonly VisibleLaserShape[];
  readonly labels: readonly VisibleLaserLabel[];
}

export const screenToMapPoint = (view: View, pixel: Pixel): Point => ({
  x: (pixel.x - view.x) / view.cellSize,
  y: (pixel.y - view.y) / view.cellSize,
});

/** Affine transform from map to screen coordinates, with its fields named as in `DOMMatrix`. */
export type MapPlane = Readonly<Record<'a' | 'b' | 'c' | 'd' | 'e' | 'f', number>>;

export interface LaserProjection {
  readonly cellSize: number;
  readonly planeAt: (point: Point) => MapPlane;
}

export const flatProjection = ({ x, y, cellSize }: View): LaserProjection => {
  const plane = { a: cellSize, b: 0, c: 0, d: cellSize, e: x, f: y };
  return { cellSize, planeAt: () => plane };
};

const projectOnto = ({ a, b, c, d, e, f }: MapPlane, { x, y }: Point): Pixel => ({
  x: a * x + c * y + e,
  y: b * x + d * y + f,
});

const projectPoint = (projection: LaserProjection, point: Point): Pixel =>
  projectOnto(projection.planeAt(point), point);

/** Traces a path in map coordinates, so that stroking it afterwards keeps an even width on screen. */
const traceOnPlane = (
  ctx: CanvasRenderingContext2D,
  { a, b, c, d, e, f }: MapPlane,
  trace: () => void,
) => {
  ctx.save();
  ctx.transform(a, b, c, d, e, f);
  ctx.beginPath();
  trace();
  ctx.restore();
};

export const laserStepFor = (cellSize: number): number =>
  Math.max(MIN_LASER_STEP, MIN_LASER_SCREEN_PX / Math.max(1, cellSize));

export const appendLaserPoint = (
  points: readonly Point[],
  next: Point,
  minStep: number = MIN_LASER_STEP,
): readonly Point[] => {
  const last = points.at(-1);
  if (last == null) return [next];
  if (points.length >= MAX_LASER_POINTS) return points;
  if (Math.hypot(next.x - last.x, next.y - last.y) < minStep) return points;
  return [...points, next];
};

export const simplifyLaserPoints = (
  points: readonly Point[],
  epsilon: number,
): readonly Point[] => {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [startIndex, endIndex] = stack.pop()!;
    const start = points[startIndex]!;
    const end = points[endIndex]!;
    let maxDist = 0;
    let maxIndex = -1;
    for (let i = startIndex + 1; i < endIndex; i++) {
      const dist = distanceToSegment(points[i]!, start, end);
      if (dist > maxDist) {
        maxDist = dist;
        maxIndex = i;
      }
    }
    if (maxDist > epsilon && maxIndex !== -1) {
      keep[maxIndex] = 1;
      stack.push([startIndex, maxIndex], [maxIndex, endIndex]);
    }
  }
  const result: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i] === 1) result.push(points[i]!);
  }
  return result;
};

export const isLaserNearBudget = (stroke: LaserStroke): boolean =>
  stroke.points.length >= LASER_SPLIT_THRESHOLD ||
  JSON.stringify(encodeLaser({ ...stroke, done: true })).length >= LASER_SPLIT_BYTES;

const isLaserPing = (points: readonly Point[]): boolean => strokeLength(points) < PING_MAX_DISTANCE;

const quantize = (value: number): number =>
  Math.max(-MAX_ABS_QUANTIZED, Math.min(MAX_ABS_QUANTIZED, Math.round(value * QUANTIZE_SCALE)));

export const encodeLaser = (stroke: LaserStroke): LaserState => {
  const count = Math.min(stroke.points.length, MAX_LASER_POINTS);
  const pt: number[] = [];
  let prevX = 0;
  let prevY = 0;
  for (let i = 0; i < count; i++) {
    const point = stroke.points[i]!;
    const qx = quantize(point.x);
    const qy = quantize(point.y);
    if (i === 0) {
      pt.push(qx, qy);
    } else {
      pt.push(qx - prevX, qy - prevY);
    }
    prevX = qx;
    prevY = qy;
  }
  const state: LaserState = {
    id: stroke.id,
    pt,
    ...(stroke.done ? { done: true } : {}),
    ...(stroke.mode == null ? {} : { mode: stroke.mode }),
    ...(stroke.angle == null || stroke.angle === DEFAULT_CONE_ANGLE ? {} : { angle: stroke.angle }),
  };
  // Each trailing pair serializes as `,dx,dy`, so trim by length instead of re-serializing.
  let bytes = JSON.stringify(state).length;
  while (pt.length > 2 && bytes > MAX_LASER_STATE_BYTES) {
    bytes -= String(pt.at(-2)).length + String(pt.at(-1)).length + 2;
    pt.length -= 2;
  }
  return state;
};

export const decodeLaser = (raw: unknown): LaserStroke | null => {
  if (typeof raw !== 'object' || raw == null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const { id, pt, done, mode, angle } = record;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0) return null;
  if (done !== undefined && typeof done !== 'boolean') return null;
  if (mode !== undefined && !isLaserShape(mode)) return null;
  if (
    angle !== undefined &&
    (mode !== 'cone' ||
      typeof angle !== 'number' ||
      !Number.isFinite(angle) ||
      angle < MIN_CONE_ANGLE ||
      angle > MAX_CONE_ANGLE)
  ) {
    return null;
  }
  if (
    !Array.isArray(pt) ||
    pt.length < 2 ||
    pt.length % 2 !== 0 ||
    pt.length > MAX_LASER_POINTS * 2 ||
    (mode !== undefined && pt.length !== 4)
  ) {
    return null;
  }
  const points: Point[] = [];
  let accX = 0;
  let accY = 0;
  for (let i = 0; i < pt.length; i += 2) {
    const dx: unknown = pt[i];
    const dy: unknown = pt[i + 1];
    if (
      typeof dx !== 'number' ||
      typeof dy !== 'number' ||
      !Number.isSafeInteger(dx) ||
      !Number.isSafeInteger(dy)
    ) {
      return null;
    }
    accX = i === 0 ? dx : accX + dx;
    accY = i === 0 ? dy : accY + dy;
    if (Math.abs(accX) > MAX_ABS_QUANTIZED || Math.abs(accY) > MAX_ABS_QUANTIZED) return null;
    points.push({ x: accX / QUANTIZE_SCALE, y: accY / QUANTIZE_SCALE });
  }
  const stroke = { id, done: done === true };
  if (mode === undefined) return { ...stroke, points };
  const endpoints = [points[0]!, points[1]!] as const;
  if (mode === 'ruler' || mode === 'circle') return { ...stroke, mode, points: endpoints };
  return { ...stroke, mode, points: endpoints, ...(angle == null ? {} : { angle }) };
};

const CHAIN_JOIN_TOLERANCE = 0.05;

interface TrackedStroke {
  stroke: LaserStroke;
  length: number;
  color: Color;
}

const trackStroke = (stroke: LaserStroke, color: Color): TrackedStroke => ({
  stroke,
  length: strokeLength(stroke.points),
  color,
});

interface LaserChain {
  strokes: TrackedStroke[];
  activeId: number | null;
  holdUntil: number;
  updatedAt: number;
  label: string;
}

interface TrackedPing {
  readonly senderKey: string;
  readonly id: number;
  readonly point: Point;
  color: Color;
  label: string;
  readonly startedAt: number;
}

const samePoints = (a: readonly Point[], b: readonly Point[]): boolean => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i]!.x !== b[i]!.x || a[i]!.y !== b[i]!.y) return false;
  }
  return true;
};

const isContinuation = (prev: LaserStroke, next: LaserStroke): boolean => {
  if (prev.mode != null || next.mode != null) return false;
  const prevEnd = prev.points.at(-1);
  const nextStart = next.points[0];
  if (prevEnd == null || nextStart == null) return false;
  return Math.hypot(nextStart.x - prevEnd.x, nextStart.y - prevEnd.y) <= CHAIN_JOIN_TOLERANCE;
};

export class LaserTracker {
  private readonly chainsBySender = new Map<string, LaserChain[]>();
  private readonly pings: TrackedPing[] = [];
  private readonly lastSeen = new Map<string, LaserStroke>();
  private readonly listeners = new Set<() => void>();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  upsert(senderKey: string, stroke: LaserStroke, color: Color, now: number): void {
    this.prune(now);
    this.apply(senderKey, stroke, color, now, '');
    this.notify();
  }

  reconcilePeers(peers: readonly PeerLaser[], now: number): void {
    this.prune(now);
    const present = new Set<string>();
    for (const peer of peers) {
      present.add(peer.id);
      this.apply(peer.id, peer.stroke, peer.color, now, peer.label);
    }
    for (const [senderKey, chains] of this.chainsBySender) {
      if (senderKey === 'self' || present.has(senderKey)) continue;
      for (const chain of [...chains]) {
        if (chain.activeId != null) {
          this.finishActiveChain(chains, chain, now);
        }
      }
      if (chains.length === 0) this.chainsBySender.delete(senderKey);
    }
    for (const senderKey of [...this.lastSeen.keys()]) {
      if (senderKey !== 'self' && !present.has(senderKey)) {
        this.lastSeen.delete(senderKey);
      }
    }
    this.notify();
  }

  private apply(
    senderKey: string,
    stroke: LaserStroke,
    color: Color,
    now: number,
    label: string,
  ): void {
    const first = stroke.points[0];
    if (first == null) return;

    const prev = this.lastSeen.get(senderKey);
    if (
      prev != null &&
      prev.id === stroke.id &&
      prev.mode === stroke.mode &&
      prev.angle === stroke.angle &&
      prev.done === stroke.done &&
      samePoints(prev.points, stroke.points)
    ) {
      this.refreshPresentation(senderKey, stroke.id, color, label);
      return;
    }
    this.lastSeen.set(senderKey, stroke);

    if (stroke.done && isLaserPing(stroke.points)) {
      this.removeStroke(senderKey, stroke.id, now);
      this.pings.push({ senderKey, id: stroke.id, point: first, color, label, startedAt: now });
      return;
    }

    let chains = this.chainsBySender.get(senderKey);
    if (chains == null) {
      chains = [];
      this.chainsBySender.set(senderKey, chains);
    }

    let chain = chains.find((item) => item.strokes.some((s) => s.stroke.id === stroke.id));
    if (chain != null) {
      const existing = chain.strokes.find((s) => s.stroke.id === stroke.id)!;
      existing.stroke = stroke;
      existing.length = strokeLength(stroke.points);
      existing.color = color;
      chain.updatedAt = now;
      chain.label = label;
    } else {
      const activeChain = chains.find((item) => item.activeId != null);
      const activeStroke = activeChain?.strokes.find((s) => s.stroke.id === activeChain.activeId);
      if (
        activeChain != null &&
        activeStroke != null &&
        isContinuation(activeStroke.stroke, stroke)
      ) {
        activeChain.strokes.push(trackStroke(stroke, color));
        activeChain.updatedAt = now;
        activeChain.label = label;
        chain = activeChain;
      } else {
        if (activeChain != null) {
          this.finishActiveChain(chains, activeChain, now);
        }
        chain = {
          strokes: [trackStroke(stroke, color)],
          activeId: null,
          holdUntil: now + LASER_HOLD_MS,
          updatedAt: now,
          label,
        };
        chains.push(chain);
      }
      this.enforceSenderCap(chains);
    }

    if (stroke.done) {
      chain.activeId = null;
      chain.holdUntil = now + LASER_HOLD_MS;
    } else {
      chain.activeId = stroke.id;
    }
  }

  private prune(now: number): void {
    for (const [senderKey, chains] of this.chainsBySender) {
      for (let i = chains.length - 1; i >= 0; i--) {
        const chain = chains[i]!;
        if (chain.strokes.length === 0 || chainFade(chain, now) >= 1) {
          chains.splice(i, 1);
        }
      }
      if (chains.length === 0) this.chainsBySender.delete(senderKey);
    }
    for (let i = this.pings.length - 1; i >= 0; i--) {
      if (now >= this.pings[i]!.startedAt + LASER_PING_MS) this.pings.splice(i, 1);
    }
  }

  snapshot(now: number): LaserFrame {
    this.prune(now);
    const lines: VisibleLaserLine[] = [];
    const shapes: VisibleLaserShape[] = [];
    const latestBySender = new Map<
      string,
      { readonly at: number; readonly item: VisibleLaserLabel }
    >();
    const considerLabel = (senderKey: string, at: number, item: VisibleLaserLabel) => {
      if (item.label === '') return;
      const existing = latestBySender.get(senderKey);
      if (existing == null || at >= existing.at) {
        latestBySender.set(senderKey, { at, item });
      }
    };

    for (const [senderKey, chains] of this.chainsBySender) {
      for (const chain of chains) {
        const fade = chainFade(chain, now);
        if (fade >= 1) continue;
        const totalLength = chain.strokes.reduce((sum, stroke) => sum + stroke.length, 0);
        let acc = 0;
        let lastVisibleHead: Pick<
          VisibleLaserLabel,
          'point' | 'color' | 'alpha' | 'surfaceAt'
        > | null = null;
        for (let i = 0; i < chain.strokes.length; i++) {
          const { stroke, length, color } = chain.strokes[i]!;
          if (stroke.mode != null) {
            const alpha = 1 - fade;
            shapes.push({ mark: stroke, color, alpha });
            const [surfaceAt, point] = stroke.points;
            lastVisibleHead = { point, color, alpha, surfaceAt };
            continue;
          }
          const startFrac = totalLength > 0 ? acc / totalLength : i / chain.strokes.length;
          acc += length;
          const endFrac = totalLength > 0 ? acc / totalLength : (i + 1) / chain.strokes.length;
          if (laserTailAlpha(endFrac, fade) <= 0) continue;
          lines.push({
            points: stroke.points,
            color,
            fade,
            startFrac,
            endFrac,
          });
          const head = stroke.points.at(-1);
          if (head != null)
            lastVisibleHead = { point: head, color, alpha: laserTailAlpha(1, fade) };
        }
        if (lastVisibleHead != null) {
          considerLabel(senderKey, chain.updatedAt, {
            id: senderKey,
            ...lastVisibleHead,
            label: chain.label,
            kind: 'line',
          });
        }
      }
    }
    const pings: VisibleLaserPing[] = this.pings.map((ping) => {
      const progress = clamp((now - ping.startedAt) / LASER_PING_MS, 0, 1);
      considerLabel(ping.senderKey, ping.startedAt, {
        id: ping.senderKey,
        point: ping.point,
        color: ping.color,
        label: ping.label,
        alpha: 1 - progress,
        kind: 'ping',
      });
      return {
        point: ping.point,
        color: ping.color,
        progress,
      };
    });
    const labels = [...latestBySender.values()].map(({ item }) => item);
    return { lines, pings, shapes, labels };
  }

  private refreshPresentation(
    senderKey: string,
    strokeId: number,
    color: Color,
    label: string,
  ): void {
    const chains = this.chainsBySender.get(senderKey);
    const chain = chains?.find((item) => item.strokes.some((s) => s.stroke.id === strokeId));
    if (chain != null) {
      chain.label = label;
      for (const s of chain.strokes) {
        if (s.stroke.id === strokeId) s.color = color;
      }
      return;
    }
    const ping = this.pings.find((item) => item.senderKey === senderKey && item.id === strokeId);
    if (ping != null) {
      ping.color = color;
      ping.label = label;
    }
  }

  private removeStroke(senderKey: string, strokeId: number, now: number): void {
    const chains = this.chainsBySender.get(senderKey);
    if (chains == null) return;
    for (let i = chains.length - 1; i >= 0; i--) {
      const chain = chains[i]!;
      const before = chain.strokes.length;
      chain.strokes = chain.strokes.filter((item) => item.stroke.id !== strokeId);
      if (chain.strokes.length === before) continue;
      if (chain.activeId === strokeId) {
        chain.activeId = null;
        chain.holdUntil = now + LASER_HOLD_MS;
      }
      if (chain.strokes.length === 0) chains.splice(i, 1);
    }
    if (chains.length === 0) this.chainsBySender.delete(senderKey);
  }

  private finishActiveChain(chains: LaserChain[], chain: LaserChain, now: number): void {
    const active = chain.strokes.find((item) => item.stroke.id === chain.activeId);
    chain.activeId = null;
    if (active != null && isLaserPing(active.stroke.points)) {
      chain.strokes = chain.strokes.filter((item) => item !== active);
      if (chain.strokes.length === 0) {
        const index = chains.indexOf(chain);
        if (index !== -1) chains.splice(index, 1);
        return;
      }
    }
    chain.holdUntil = now + LASER_HOLD_MS;
  }

  private enforceSenderCap(chains: LaserChain[]): void {
    let total = chains.reduce((sum, chain) => sum + chain.strokes.length, 0);
    while (total > MAX_STROKES_PER_SENDER && chains.length > 0) {
      const oldest = chains[0]!;
      oldest.strokes.shift();
      total--;
      if (oldest.strokes.length === 0) chains.shift();
    }
  }
}

const chainFade = (chain: LaserChain, now: number): number =>
  chain.activeId != null ? 0 : clamp((now - chain.holdUntil) / LASER_FADE_MS, 0, 1);

const strokeLength = (points: readonly Point[]): number => {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    total += Math.hypot(curr.x - prev.x, curr.y - prev.y);
  }
  return total;
};

export const laserTailAlpha = (positionFrac: number, fade: number): number => {
  if (fade <= 0) return 1;
  if (fade >= 1) return 0;
  const front = fade * (1 + FADE_BAND);
  return clamp((positionFrac - (front - FADE_BAND)) / FADE_BAND, 0, 1);
};

interface QuadPiece {
  readonly a: Pixel;
  readonly c: Pixel;
  readonly b: Pixel;
  readonly length: number;
}

const quadPoint = (a: Pixel, c: Pixel, b: Pixel, u: number): Pixel => {
  const inv = 1 - u;
  return {
    x: inv * inv * a.x + 2 * inv * u * c.x + u * u * b.x,
    y: inv * inv * a.y + 2 * inv * u * c.y + u * u * b.y,
  };
};

const buildQuadPieces = (projection: LaserProjection, points: readonly Point[]): QuadPiece[] => {
  const screen = points.map((pt) => projectPoint(projection, pt));
  if (screen.length < 2) return [];
  const makePiece = (a: Pixel, c: Pixel, b: Pixel): QuadPiece => ({
    a,
    c,
    b,
    length: Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(b.x - c.x, b.y - c.y) || 1e-4,
  });
  if (screen.length === 2) {
    const a = screen[0]!;
    const b = screen[1]!;
    return [makePiece(a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, b)];
  }
  const pieces: QuadPiece[] = [];
  let start = screen[0]!;
  for (let i = 1; i < screen.length - 1; i++) {
    const ctrl = screen[i]!;
    const next = screen[i + 1]!;
    const end = { x: (ctrl.x + next.x) / 2, y: (ctrl.y + next.y) / 2 };
    pieces.push(makePiece(start, ctrl, end));
    start = end;
  }
  const last = screen.at(-1)!;
  pieces.push(makePiece(start, { x: (start.x + last.x) / 2, y: (start.y + last.y) / 2 }, last));
  return pieces;
};

interface FadingSegment {
  readonly from: Pixel;
  readonly to: Pixel;
  readonly alpha: number;
}

const drawFadingLine = (
  ctx: CanvasRenderingContext2D,
  projection: LaserProjection,
  line: VisibleLaserLine,
  strokeWidth: number,
  haloWidth: number,
  halo: Color,
) => {
  const pieces = buildQuadPieces(projection, line.points);
  if (pieces.length === 0) return;
  const totalLen = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const fracSpan = line.endFrac - line.startFrac;
  const segments: FadingSegment[] = [];
  let accLen = 0;

  for (const piece of pieces) {
    const pieceStart = line.startFrac + (accLen / totalLen) * fracSpan;
    accLen += piece.length;
    const pieceEnd = line.startFrac + (accLen / totalLen) * fracSpan;
    const pieceSpan = pieceEnd - pieceStart;
    const steps = Math.max(1, Math.min(32, Math.ceil(pieceSpan / MAX_FADE_SEG_FRAC)));
    let prev = piece.a;
    for (let step = 1; step <= steps; step++) {
      const u = step / steps;
      const next = step === steps ? piece.b : quadPoint(piece.a, piece.c, piece.b, u);
      const midFrac = pieceStart + ((step - 0.5) / steps) * pieceSpan;
      const alpha = laserTailAlpha(midFrac, line.fade);
      if (alpha > 0.005) {
        segments.push({ from: prev, to: next, alpha });
      }
      prev = next;
    }
  }

  if (segments.length === 0) return;
  const lastSeg = segments.at(-1)!;
  const headAlpha = laserTailAlpha(line.endFrac, line.fade);
  const headAngle = Math.atan2(lastSeg.to.y - lastSeg.from.y, lastSeg.to.x - lastSeg.from.x);

  const strokePass = (color: Color, width: number, alphaScale: number) => {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'butt';
    for (const seg of segments) {
      ctx.globalAlpha = seg.alpha * alphaScale;
      ctx.beginPath();
      ctx.moveTo(seg.from.x, seg.from.y);
      ctx.lineTo(seg.to.x, seg.to.y);
      ctx.stroke();
    }
    if (headAlpha > 0.005) {
      ctx.globalAlpha = headAlpha * alphaScale;
      ctx.beginPath();
      ctx.arc(
        lastSeg.to.x,
        lastSeg.to.y,
        width / 2,
        headAngle - Math.PI / 2,
        headAngle + Math.PI / 2,
      );
      ctx.closePath();
      ctx.fill();
    }
  };

  strokePass(halo, haloWidth, 0.65);
  strokePass(line.color, strokeWidth, 1);
  ctx.lineCap = 'round';
};

const traceSmoothLine = (
  ctx: CanvasRenderingContext2D,
  projection: LaserProjection,
  points: readonly Point[],
) => {
  const pieces = buildQuadPieces(projection, points);
  ctx.beginPath();
  ctx.moveTo(pieces[0]!.a.x, pieces[0]!.a.y);
  for (const { c, b } of pieces) ctx.quadraticCurveTo(c.x, c.y, b.x, b.y);
};

const LABEL_FONT_SIZE = 11;
const LABEL_PADDING = 3;
const LABEL_RADIUS = 3;
const LABEL_MARGIN = 4;
const LABEL_LINE_OFFSET = 8;
const PEER_CURSOR_HIDE_MIN_PX = 120;
const PEER_CURSOR_HIDE_CELLS = 3;

const isCoveredByPeerCursor = (
  anchor: Pixel,
  peerCenter: Pixel,
  cellSize: number,
  width: number,
  height: number,
): boolean => {
  if (peerCenter.x < 0 || peerCenter.x > width || peerCenter.y < 0 || peerCenter.y > height) {
    return false;
  }
  const threshold = Math.max(PEER_CURSOR_HIDE_MIN_PX, cellSize * PEER_CURSOR_HIDE_CELLS);
  return Math.hypot(anchor.x - peerCenter.x, anchor.y - peerCenter.y) < threshold;
};

const drawLaserLabels = (
  ctx: CanvasRenderingContext2D,
  projection: LaserProjection,
  width: number,
  height: number,
  labels: readonly VisibleLaserLabel[],
  measurements: readonly MeasurementLabel[],
  peerCursors: readonly PeerCursorAnchor[],
) => {
  if (labels.length === 0 && measurements.length === 0) return;
  const cursorById = new Map(peerCursors.map((peer) => [peer.id, peer.center]));
  ctx.font = `${LABEL_FONT_SIZE}px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const pillHeight = LABEL_FONT_SIZE + LABEL_PADDING * 2;
  const maxY = Math.max(LABEL_MARGIN, height - pillHeight - LABEL_MARGIN);

  for (const item of [...labels, ...measurements]) {
    const anchor =
      item.kind === 'measurement'
        ? item.anchor
        : projectOnto(projection.planeAt(item.surfaceAt ?? item.point), item.point);
    const peerCenter = item.kind === 'measurement' ? undefined : cursorById.get(item.id);
    if (
      peerCenter != null &&
      isCoveredByPeerCursor(anchor, peerCenter, projection.cellSize, width, height)
    ) {
      continue;
    }
    const pillWidth = ctx.measureText(item.label).width + LABEL_PADDING * 2;
    const maxX = Math.max(LABEL_MARGIN, width - pillWidth - LABEL_MARGIN);

    let x: number;
    let y: number;
    if (item.kind !== 'line') {
      const gap =
        item.kind === 'ping' ? Math.max(12, projection.cellSize * 0.45) : LABEL_LINE_OFFSET;
      x = clamp(anchor.x - pillWidth / 2, LABEL_MARGIN, maxX);
      const above = anchor.y - gap - pillHeight;
      y = above >= LABEL_MARGIN ? above : Math.min(anchor.y + gap, maxY);
    } else {
      const right = anchor.x + LABEL_LINE_OFFSET;
      x =
        right <= maxX
          ? Math.max(LABEL_MARGIN, right)
          : clamp(anchor.x - LABEL_LINE_OFFSET - pillWidth, LABEL_MARGIN, maxX);
      const below = anchor.y + LABEL_LINE_OFFSET;
      y =
        below <= maxY
          ? Math.max(LABEL_MARGIN, below)
          : clamp(anchor.y - LABEL_LINE_OFFSET - pillHeight, LABEL_MARGIN, maxY);
    }

    ctx.beginPath();
    ctx.roundRect(x, y, pillWidth, pillHeight, LABEL_RADIUS);
    ctx.globalAlpha = 0.45 * item.alpha;
    ctx.strokeStyle = readableOn(item.color);
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.globalAlpha = item.alpha;
    ctx.fillStyle = item.color;
    ctx.fill();

    ctx.fillStyle = labelTextOn(item.color);
    ctx.fillText(item.label, x + LABEL_PADDING, y + pillHeight / 2);
  }
};

const drawLaserDot = (
  ctx: CanvasRenderingContext2D,
  center: Point,
  color: Color,
  alpha: number,
  radius: number,
  haloRadius: number,
  haloAlpha = 0.65,
) => {
  ctx.globalAlpha = haloAlpha * alpha;
  ctx.fillStyle = readableOn(color);
  ctx.beginPath();
  ctx.arc(center.x, center.y, haloRadius, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  ctx.fill();
};

interface LaserCoveragePath {
  readonly mark: LaserShapeMark;
  readonly map: LaserMap;
  readonly endpoints: LaserEndpoints;
  readonly highlight: Path2D;
  readonly boundary: Path2D | null;
  readonly cellCount: number;
}

// The outline and cell coverage stay in map units while the view and opacity change.
const laserCoveragePaths = new WeakMap<LaserEndpoints, LaserCoveragePath>();

const laserCoveragePath = (map: LaserMap, mark: LaserShapeMark): LaserCoveragePath => {
  const { points, mode, angle } = mark;
  const cached = laserCoveragePaths.get(points);
  if (cached?.map === map && cached.mark.mode === mode && cached.mark.angle === angle) {
    return cached;
  }
  const { endpoints, cells, boundaryCells } = laserCoverage(map, mark, points);
  const layout = layoutFor(map);
  const highlight = new Path2D();
  for (const cell of cells) tracePolygon(highlight, layout.corners(LASER_MAP_VIEW, cell));
  const boundary = boundaryCells.length === 0 ? null : new Path2D();
  if (boundary != null) {
    for (const cell of boundaryCells) {
      const center = layout.center(LASER_MAP_VIEW, cell);
      const corners = layout.corners(LASER_MAP_VIEW, cell).map((corner) => ({
        x: center.x + (corner.x - center.x) * 0.9,
        y: center.y + (corner.y - center.y) * 0.9,
      }));
      tracePolygon(boundary, corners);
    }
  }
  const coverage = { mark, map, endpoints, highlight, boundary, cellCount: cells.length };
  laserCoveragePaths.set(points, coverage);
  return coverage;
};

const drawLaserShape = (
  ctx: CanvasRenderingContext2D,
  projection: LaserProjection,
  { color, alpha }: VisibleLaserShape,
  { mark, endpoints: [from, to], highlight, boundary, cellCount }: LaserCoveragePath,
  strokeWidth: number,
  haloWidth: number,
) => {
  const plane = projection.planeAt(from);
  const start = projectOnto(plane, from);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const radius = Math.hypot(dx, dy);
  if (cellCount > 0 || boundary != null) {
    ctx.save();
    ctx.transform(plane.a, plane.b, plane.c, plane.d, plane.e, plane.f);
    if (cellCount > 0) {
      ctx.globalAlpha = alpha * 0.2;
      ctx.fillStyle = color;
      ctx.fill(highlight);
    }
    if (boundary != null) {
      const dash = clamp(projection.cellSize / 10, 1.5, 4) / projection.cellSize;
      ctx.globalAlpha = alpha * 0.55;
      ctx.strokeStyle = color;
      ctx.lineWidth = clamp(projection.cellSize / 32, 0.75, 1.25) / projection.cellSize;
      ctx.setLineDash([dash, dash]);
      ctx.stroke(boundary);
    }
    ctx.restore();
  }
  if (radius < 1e-6) {
    drawLaserDot(ctx, start, color, alpha, strokeWidth * 0.6, haloWidth * 0.6);
    return;
  }

  traceOnPlane(ctx, plane, () => {
    switch (mark.mode) {
      case 'ruler': {
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        const tick = Math.max(3, strokeWidth) / projection.cellSize;
        const tx = (-dy / radius) * tick;
        const ty = (dx / radius) * tick;
        for (const { x, y } of [from, to]) {
          ctx.moveTo(x - tx, y - ty);
          ctx.lineTo(x + tx, y + ty);
        }
        break;
      }
      case 'cone': {
        const angle = Math.atan2(dy, dx);
        const halfAngle = coneHalfAngle(mark.angle);
        ctx.moveTo(from.x, from.y);
        ctx.arc(from.x, from.y, radius, angle - halfAngle, angle + halfAngle);
        ctx.closePath();
        break;
      }
      case 'circle':
        ctx.arc(from.x, from.y, radius, 0, Math.PI * 2);
        ctx.closePath();
        break;
    }
  });
  ctx.globalAlpha = alpha * 0.55;
  ctx.strokeStyle = readableOn(color);
  ctx.lineWidth = haloWidth;
  ctx.stroke();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.stroke();

  if (mark.mode === 'circle') {
    const end = projectOnto(plane, to);
    const dash = clamp(projection.cellSize / 8, 3, 6);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(end.x, end.y);
    ctx.setLineDash([dash, dash]);
    ctx.globalAlpha = alpha * 0.45;
    ctx.strokeStyle = readableOn(color);
    ctx.lineWidth = haloWidth * 0.75;
    ctx.stroke();
    ctx.globalAlpha = alpha * 0.75;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, strokeWidth * 0.75);
    ctx.stroke();
    ctx.restore();
    drawLaserDot(ctx, start, color, alpha, strokeWidth * 0.6, haloWidth * 0.6);
  }
};

export const laserShapeDistance = (
  mode: LaserShape,
  endpoints: LaserEndpoints,
  cellCount: number,
): number | null => {
  if (mode === 'ruler') return cellCount - 1;
  const [start, end] = endpoints;
  const radius = Math.hypot(end.x - start.x, end.y - start.y);
  return radius <= 1e-6 ? null : Math.round(radius * 10) / 10;
};

export const laserShapeLabel = (
  mark: LaserShapeOptions,
  distance: number,
  distanceLabel: (count: number) => string,
): string => {
  const length = distanceLabel(distance);
  if (mark.mode !== 'cone') return length;
  const angle = Math.round((mark.angle ?? DEFAULT_CONE_ANGLE) * 10) / 10;
  return `${length} · ${angle}°`;
};

export interface LaserMeasurements {
  readonly map: LaserMap;
  readonly distanceLabel: (count: number) => string;
}

export interface LaserPreview {
  readonly point: Point;
  readonly color: Color;
}

export const hasVisibleLasers = ({ lines, pings, shapes }: LaserFrame): boolean =>
  lines.length > 0 || pings.length > 0 || shapes.length > 0;

export const drawLasers = (
  ctx: CanvasRenderingContext2D,
  projection: LaserProjection,
  width: number,
  height: number,
  frame: LaserFrame,
  peerCursors: readonly PeerCursorAnchor[],
  { map, distanceLabel }: LaserMeasurements,
  preview: LaserPreview | null = null,
) => {
  ctx.clearRect(0, 0, width, height);
  if (!hasVisibleLasers(frame) && preview == null) return;

  const strokeWidth = Math.max(2.5, projection.cellSize * 0.1);
  const haloWidth = strokeWidth + Math.max(2, projection.cellSize * 0.08);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const measurements: MeasurementLabel[] = [];
  for (const shape of frame.shapes) {
    const coverage = laserCoveragePath(map, shape.mark);
    drawLaserShape(
      ctx,
      projection,
      shape,
      coverage,
      Math.max(1.5, strokeWidth * 0.7),
      haloWidth * 0.75,
    );
    const distance = laserShapeDistance(shape.mark.mode, coverage.endpoints, coverage.cellCount);
    if (distance != null) {
      const [start, end] = coverage.endpoints;
      measurements.push({
        kind: 'measurement',
        anchor: projectOnto(projection.planeAt(start), {
          x: (start.x + end.x) / 2,
          y: (start.y + end.y) / 2,
        }),
        color: shape.color,
        alpha: shape.alpha,
        label: laserShapeLabel(shape.mark, distance, distanceLabel),
      });
    }
  }

  for (const line of frame.lines) {
    if (line.points.length === 0) continue;
    const halo = readableOn(line.color);
    if (line.points.length === 1) {
      const alpha = laserTailAlpha(line.endFrac, line.fade);
      if (alpha <= 0) continue;
      drawLaserDot(
        ctx,
        projectPoint(projection, line.points[0]!),
        line.color,
        alpha,
        strokeWidth * 0.6,
        haloWidth * 0.6,
      );
      continue;
    }

    if (line.fade <= 0 || laserTailAlpha(line.startFrac, line.fade) >= 1) {
      traceSmoothLine(ctx, projection, line.points);
      ctx.globalAlpha = 0.65;
      ctx.strokeStyle = halo;
      ctx.lineWidth = haloWidth;
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = line.color;
      ctx.lineWidth = strokeWidth;
      ctx.stroke();
      continue;
    }

    drawFadingLine(ctx, projection, line, strokeWidth, haloWidth, halo);
  }

  for (const ping of frame.pings) {
    const alpha = 1 - ping.progress;
    if (alpha <= 0) continue;
    const plane = projection.planeAt(ping.point);
    const center = projectOnto(plane, ping.point);
    const eased = 1 - (1 - ping.progress) ** 3;
    const radius = Math.max(4, projection.cellSize * (0.15 + 0.7 * eased));
    const halo = readableOn(ping.color);

    traceOnPlane(ctx, plane, () =>
      ctx.arc(ping.point.x, ping.point.y, radius / projection.cellSize, 0, Math.PI * 2),
    );
    ctx.globalAlpha = 0.65 * alpha;
    ctx.strokeStyle = halo;
    ctx.lineWidth = haloWidth;
    ctx.stroke();

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = ping.color;
    ctx.lineWidth = strokeWidth;
    ctx.stroke();

    if (ping.progress < 0.6) {
      const dotAlpha = 1 - ping.progress / 0.6;
      ctx.globalAlpha = dotAlpha;
      ctx.fillStyle = ping.color;
      ctx.beginPath();
      ctx.arc(center.x, center.y, Math.max(2.5, strokeWidth * 0.75), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (preview != null) {
    const radius = Math.max(3, strokeWidth * 0.9);
    drawLaserDot(
      ctx,
      projectPoint(projection, preview.point),
      preview.color,
      0.9,
      radius,
      radius + 1.5,
      0.83,
    );
  }

  drawLaserLabels(ctx, projection, width, height, frame.labels, measurements, peerCursors);
  ctx.globalAlpha = 1;
};
