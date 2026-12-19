import { type MapDimensions, type Point } from './model';

export const samePoint = (a: Point | null | undefined, b: Point): boolean =>
  a?.x === b.x && a.y === b.y;

export const distanceToSegment = (point: Point, start: Point, end: Point): number => {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = Math.max(
    0,
    Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSq),
  );
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
};

/**
 * `hex` is pointy-top odd-r: odd rows shift right by half a cell. `flat-hex` is flat-top odd-q, the
 * transpose of `hex`.
 */
export type GridKind = 'square' | 'hex' | 'flat-hex';

export const GRID_KINDS: readonly GridKind[] = ['square', 'hex', 'flat-hex'];

export const isHexGrid = (grid: GridKind): boolean => grid !== 'square';

export const transposePoint = ({ x, y }: Point): Point => ({ x: y, y: x });

export const transposeDimensions = ({ width, height }: MapDimensions): MapDimensions => ({
  width: height,
  height: width,
});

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
  switch (grid) {
    case 'square':
      return SQUARE_DIRECTIONS.map(({ x, y }) => ({ x: point.x + x, y: point.y + y }));
    case 'hex':
      return hexNeighbors(point);
    case 'flat-hex':
      return hexNeighbors(transposePoint(point)).map(transposePoint);
  }
};

const hexNeighbors = (point: Point): Point[] => {
  const { q, r } = toAxial(point);
  return HEX_DIRECTIONS.map((direction) => fromAxial({ q: q + direction.q, r: r + direction.r }));
};

export const distance = (grid: GridKind, a: Point, b: Point): number => {
  switch (grid) {
    case 'square':
      return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
    case 'hex':
      return hexDistance(a, b);
    case 'flat-hex':
      return hexDistance(transposePoint(a), transposePoint(b));
  }
};

const hexDistance = (a: Point, b: Point): number => {
  const from = toAxial(a);
  const to = toAxial(b);
  const dq = from.q - to.q;
  const dr = from.r - to.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
};

export const line = (grid: GridKind, from: Point, to: Point): Point[] => {
  switch (grid) {
    case 'square':
      return squareLine(from, to);
    case 'hex':
      return hexLine(from, to);
    case 'flat-hex':
      return hexLine(transposePoint(from), transposePoint(to)).map(transposePoint);
  }
};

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
  const steps = hexDistance(from, to);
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

/** Rounds fractional axial coordinates to a cell of a `hex` map. */
export const axialToCell = (q: number, r: number): Point => fromAxial(roundAxial(q, r));

/** Hex maps apply the displacement in axial coordinates, since odd rows or columns are shifted. */
export const translate = (grid: GridKind, point: Point, from: Point, to: Point): Point => {
  switch (grid) {
    case 'square':
      return { x: point.x + to.x - from.x, y: point.y + to.y - from.y };
    case 'hex':
      return hexTranslate(point, from, to);
    case 'flat-hex':
      return transposePoint(
        hexTranslate(transposePoint(point), transposePoint(from), transposePoint(to)),
      );
  }
};

const hexTranslate = (point: Point, from: Point, to: Point): Point => {
  const p = toAxial(point);
  const a = toAxial(from);
  const b = toAxial(to);
  return fromAxial({ q: p.q + b.q - a.q, r: p.r + b.r - a.r });
};

/** Where an arrow key moves the origin. Hex maps skip a row or column across a vertex. */
export const nudgeTarget = (grid: GridKind, dx: number, dy: number): Point => ({
  x: grid === 'flat-hex' ? dx * 2 : dx,
  y: grid === 'hex' ? dy * 2 : dy,
});
