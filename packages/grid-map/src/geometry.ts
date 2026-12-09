import { type Point } from './model';

/** Hex maps use pointy-top hexagons in odd-r layout: odd rows are shifted right by half a cell. */
export type GridKind = 'square' | 'hex';

interface Axial {
  readonly q: number;
  readonly r: number;
}

const toAxial = ({ x, y }: Point): Axial => ({ q: x - (y - (y & 1)) / 2, r: y });

const fromAxial = ({ q, r }: Axial): Point => ({ x: q + (r - (r & 1)) / 2, y: r });

/** Axial directions in the order of the hexagon edges: E, SE, SW, W, NW, NE (y grows downwards). */
const HEX_DIRECTIONS: readonly Axial[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

const SQUARE_DIRECTIONS: readonly Point[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

/** In edge order. */
export const neighbors = (grid: GridKind, point: Point): Point[] => {
  if (grid === 'square') {
    return SQUARE_DIRECTIONS.map(({ x, y }) => ({ x: point.x + x, y: point.y + y }));
  }
  const { q, r } = toAxial(point);
  return HEX_DIRECTIONS.map((direction) => fromAxial({ q: q + direction.q, r: r + direction.r }));
};

export const distance = (grid: GridKind, a: Point, b: Point): number => {
  if (grid === 'square') return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  const from = toAxial(a);
  const to = toAxial(b);
  const dq = from.q - to.q;
  const dr = from.r - to.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
};

export const line = (grid: GridKind, from: Point, to: Point): Point[] =>
  grid === 'square' ? squareLine(from, to) : hexLine(from, to);

const squareLine = (from: Point, to: Point): Point[] => {
  const points: Point[] = [];
  let { x, y } = from;
  const dx = Math.abs(to.x - x);
  const dy = -Math.abs(to.y - y);
  const sx = x < to.x ? 1 : -1;
  const sy = y < to.y ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    points.push({ x, y });
    if (x === to.x && y === to.y) return points;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += sx;
    }
    if (doubled <= dx) {
      error += dx;
      y += sy;
    }
  }
};

const hexLine = (from: Point, to: Point): Point[] => {
  const steps = distance('hex', from, to);
  const a = toAxial(from);
  const b = toAxial(to);
  const points: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    // Nudge off exact ties so that rounding is consistent along the line.
    points.push(fromAxial(roundAxial(lerp(a.q, b.q, t) + 1e-6, lerp(a.r, b.r, t) + 1e-6)));
  }
  return points;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const roundAxial = (q: number, r: number): Axial => {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  return { q: rq, r: rr };
};

export const axialToCell = (q: number, r: number): Point => fromAxial(roundAxial(q, r));

/** On hex maps, odd rows are shifted, so the displacement is applied in axial coordinates. */
export const translate = (grid: GridKind, point: Point, from: Point, to: Point): Point => {
  if (grid === 'square') return { x: point.x + to.x - from.x, y: point.y + to.y - from.y };
  const p = toAxial(point);
  const a = toAxial(from);
  const b = toAxial(to);
  return fromAxial({ q: p.q + b.q - a.q, r: p.r + b.r - a.r });
};

/** Hex maps have no vertical neighbor: up and down move two rows. */
export const nudge = (grid: GridKind, dx: number, dy: number): [Point, Point] => [
  { x: 0, y: 0 },
  { x: dx, y: grid === 'hex' ? dy * 2 : dy },
];
