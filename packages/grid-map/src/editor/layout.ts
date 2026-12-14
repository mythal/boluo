import { axialToCell, neighbors } from '../geometry';
import {
  type CellRange,
  type GridMap,
  type MapDimensions,
  type Point,
  clipCellRange,
  parseCellKey,
} from '../model';
import type { Selection } from '../selection';
import { type Area, type View } from './state';

export const FONT_FAMILY = 'system-ui, sans-serif';
export const MIN_GRID_LINE_CELL_SIZE = 12;

export interface Pixel {
  readonly x: number;
  readonly y: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface CellBox {
  readonly left: number;
  readonly top: number;
  readonly size: number;
}

/** `view.cellSize` is the distance between the centers of horizontally adjacent cells. */
export interface Layout {
  /** May be outside the map. */
  cellAt(view: View, px: number, py: number): Point;
  center(view: View, cell: Point): Pixel;
  /** Edge `i` runs from corner `i` to corner `i + 1`. */
  corners(view: View, cell: Point): Pixel[];
  lineBox(view: View, cell: Point): CellBox | null;
  /** In the same order as the edges. */
  edgeNeighbors(cell: Point): Point[];
  mapSize(map: MapDimensions, cellSize: number): Size;
  visibleRange(map: MapDimensions, view: View, width: number, height: number): CellRange;
  contentSize(cellSize: number): number;
  badgeAnchor(view: View, cell: Point): Pixel;
  maxBadgeWidth(cellSize: number): number;
}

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
  lineBox: (view, { x, y }) => ({
    left: view.x + x * view.cellSize,
    top: view.y + y * view.cellSize,
    size: view.cellSize,
  }),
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
    return clipCellRange(map, { x0: start.x, y0: start.y, x1: end.x, y1: end.y });
  },
  contentSize: (cellSize) => cellSize * 0.66,
  badgeAnchor: (view, { x, y }) => {
    const size = view.cellSize;
    const inset = Math.max(1.5, size * 0.06);
    return { x: view.x + (x + 1) * size - inset, y: view.y + (y + 1) * size - inset };
  },
  maxBadgeWidth: (cellSize) => cellSize * 0.72,
};

const SQRT3 = Math.sqrt(3);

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
  lineBox: () => null,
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
    return clipCellRange(map, {
      x0: Math.floor((0 - view.x) / view.cellSize) - 1,
      y0: Math.floor((0 - view.y) / rowHeight) - 1,
      x1: Math.ceil((width - view.x) / view.cellSize) + 1,
      y1: Math.ceil((height - view.y) / rowHeight) + 1,
    });
  },
  contentSize: (cellSize) => cellSize * 0.6,
  badgeAnchor: (view, cell) => {
    const center = hexLayout.center(view, cell);
    return { x: center.x + view.cellSize * 0.35, y: center.y + view.cellSize * 0.35 };
  },
  maxBadgeWidth: (cellSize) => cellSize * 0.56,
};

export const layoutFor = (map: GridMap): Layout => (map.grid === 'hex' ? hexLayout : squareLayout);

export const selectionInView = (
  layout: Layout,
  view: View,
  selection: Selection,
  area: Area,
): boolean => {
  // Disjoint selections can straddle the viewport without any selected cell in it.
  for (const key of selection) {
    const { x, y } = layout.center(view, parseCellKey(key));
    // Distance from the center to the nearest point in the viewport.
    const dx = Math.max(area.x - x, 0, x - area.x - area.width);
    const dy = Math.max(area.y - y, 0, y - area.y - area.height);
    if (dx >= view.cellSize / 2) continue;
    if (layout === hexLayout ? dx + SQRT3 * dy < view.cellSize : dy < view.cellSize / 2)
      return true;
  }
  return false;
};
