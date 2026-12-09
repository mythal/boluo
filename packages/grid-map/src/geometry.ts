import { type Point } from './model';

/**
 * Grid topology.
 *
 * Both kinds store cells by column and row, so map bounds and sparse storage work the same way.
 * Hex maps use pointy-top hexagons in "odd-r" offset layout: odd rows are shifted right by half
 * a cell, which keeps every row a straight horizontal line, like a line of text.
 * Neighbors, distances, lines, and translations are computed in axial coordinates.
 */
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

/** Cells sharing an edge with `point`. Square: 4, hex: 6 (in edge order). */
export const neighbors = (grid: GridKind, point: Point): Point[] => {
  if (grid === 'square') {
    return SQUARE_DIRECTIONS.map(({ x, y }) => ({ x: point.x + x, y: point.y + y }));
  }
  const { q, r } = toAxial(point);
  return HEX_DIRECTIONS.map((direction) => fromAxial({ q: q + direction.q, r: r + direction.r }));
};

/** Steps between two cells. Square: Chebyshev distance (diagonals count as one), hex: hex steps. */
export const distance = (grid: GridKind, a: Point, b: Point): number => {
  if (grid === 'square') return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  const from = toAxial(a);
  const to = toAxial(b);
  const dq = from.q - to.q;
  const dr = from.r - to.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
};

/** Cells on the straight line between two cells, both ends included, without gaps. */
export const line = (grid: GridKind, from: Point, to: Point): Point[] =>
  grid === 'square' ? squareLine(from, to) : hexLine(from, to);

const squareLine = (from: Point, to: Point): Point[] => {
  // Bresenham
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

/** Round fractional axial coordinates to the nearest hex. */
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

/** Convert rounded axial coordinates (e.g. from pixel picking) to a cell. */
export const axialToCell = (q: number, r: number): Point => fromAxial(roundAxial(q, r));

/**
 * Apply the displacement between two cells to `point`.
 *
 * On hex maps, offset coordinates cannot simply be added: odd rows are shifted, so the
 * displacement is applied in axial coordinates. This keeps shapes intact when moving.
 */
export const translate = (grid: GridKind, point: Point, from: Point, to: Point): Point => {
  if (grid === 'square') return { x: point.x + to.x - from.x, y: point.y + to.y - from.y };
  const p = toAxial(point);
  const a = toAxial(from);
  const b = toAxial(to);
  return fromAxial({ q: p.q + b.q - a.q, r: p.r + b.r - a.r });
};

/**
 * The displacement for nudging with an arrow key, as a pair of cells.
 * Hex maps have no vertical neighbor, so up and down move two rows, which stays in the same column.
 */
export const nudge = (grid: GridKind, dx: number, dy: number): [Point, Point] => [
  { x: 0, y: 0 },
  { x: dx, y: grid === 'hex' ? dy * 2 : dy },
];
