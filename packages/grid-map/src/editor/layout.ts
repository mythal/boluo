import { axialToCell, neighbors } from '../geometry';
import { type GridMap, type Point } from '../model';
import { type View } from './state';

/** A position in the viewport, in CSS pixels. */
export interface Pixel {
  readonly x: number;
  readonly y: number;
}

export interface CellRange {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/**
 * Where cells are on screen. `view.cellSize` is the distance between the centers of
 * horizontally adjacent cells, for both kinds of grid.
 */
export interface Layout {
  /** The cell under a viewport position. May be outside the map. */
  cellAt(view: View, px: number, py: number): Point;
  center(view: View, cell: Point): Pixel;
  /** Outline corners in order. Edge `i` runs from corner `i` to corner `i + 1`. */
  corners(view: View, cell: Point): Pixel[];
  /** The neighbor across each edge, in the same order as the edges. */
  edgeNeighbors(cell: Point): Point[];
  /** Size of the whole map in pixels. */
  mapSize(map: GridMap, cellSize: number): { width: number; height: number };
  /** Cells that may be visible in a viewport, clipped to the map. */
  visibleRange(map: GridMap, view: View, width: number, height: number): CellRange;
  /** The side of the square that text and emoji are fitted into. */
  contentSize(cellSize: number): number;
}

const clipRange = (map: GridMap, range: CellRange): CellRange => ({
  x0: Math.max(0, range.x0),
  y0: Math.max(0, range.y0),
  x1: Math.min(map.width - 1, range.x1),
  y1: Math.min(map.height - 1, range.y1),
});

const squareLayout: Layout = {
  cellAt: (view, px, py) => ({
    x: Math.floor((px - view.x) / view.cellSize),
    y: Math.floor((py - view.y) / view.cellSize),
  }),
  center: (view, { x, y }) => ({
    x: view.x + (x + 0.5) * view.cellSize,
    y: view.y + (y + 0.5) * view.cellSize,
  }),
  corners: (view, { x, y }) => {
    const size = view.cellSize;
    const left = view.x + x * size;
    const top = view.y + y * size;
    return [
      { x: left, y: top },
      { x: left + size, y: top },
      { x: left + size, y: top + size },
      { x: left, y: top + size },
    ];
  },
  edgeNeighbors: ({ x, y }) => [
    { x, y: y - 1 },
    { x: x + 1, y },
    { x, y: y + 1 },
    { x: x - 1, y },
  ],
  mapSize: (map, cellSize) => ({ width: map.width * cellSize, height: map.height * cellSize }),
  visibleRange: (map, view, width, height) => {
    const start = squareLayout.cellAt(view, 0, 0);
    const end = squareLayout.cellAt(view, width, height);
    return clipRange(map, { x0: start.x, y0: start.y, x1: end.x, y1: end.y });
  },
  contentSize: (cellSize) => cellSize * 0.66,
};

const SQRT3 = Math.sqrt(3);

/** Pointy-top hexagons, odd rows shifted right by half a cell. */
const hexLayout: Layout = {
  cellAt: (view, px, py) => {
    const radius = view.cellSize / SQRT3;
    const x = px - view.x - view.cellSize / 2;
    const y = py - view.y - radius;
    return axialToCell(((SQRT3 / 3) * x - y / 3) / radius, ((2 / 3) * y) / radius);
  },
  center: (view, { x, y }) => {
    const radius = view.cellSize / SQRT3;
    return {
      x: view.x + view.cellSize * (x + 0.5 * (y & 1)) + view.cellSize / 2,
      y: view.y + radius + y * 1.5 * radius,
    };
  },
  corners: (view, cell) => {
    const radius = view.cellSize / SQRT3;
    const center = hexLayout.center(view, cell);
    return Array.from({ length: 6 }, (_, i) => {
      const angle = (Math.PI / 180) * (60 * i - 30);
      return { x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle) };
    });
  },
  edgeNeighbors: (cell) => neighbors('hex', cell),
  mapSize: (map, cellSize) => {
    const radius = cellSize / SQRT3;
    return {
      width: cellSize * (map.width + (map.height > 1 ? 0.5 : 0)),
      height: radius * (2 + 1.5 * (map.height - 1)),
    };
  },
  visibleRange: (map, view, width, height) => {
    const rowHeight = (1.5 * view.cellSize) / SQRT3;
    return clipRange(map, {
      x0: Math.floor((0 - view.x) / view.cellSize) - 1,
      y0: Math.floor((0 - view.y) / rowHeight) - 1,
      x1: Math.ceil((width - view.x) / view.cellSize) + 1,
      y1: Math.ceil((height - view.y) / rowHeight) + 1,
    });
  },
  contentSize: (cellSize) => cellSize * 0.6,
};

export const layoutFor = (map: GridMap): Layout => (map.grid === 'hex' ? hexLayout : squareLayout);
