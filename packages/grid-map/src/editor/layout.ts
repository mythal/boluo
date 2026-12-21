import { axialToCell, neighbors, transposeDimensions, transposePoint } from '../geometry';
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

/** Where a cell is on screen, whatever drew it. */
export interface CellOutline {
  readonly corners: readonly Pixel[];
  readonly center: Pixel;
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

/** `view.cellSize` is the center distance along a row, or a column on flat-hex maps. */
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
  textArea(cellSize: number): Size;
  badgeAnchor(view: View, cell: Point): Pixel;
  maxBadgeWidth(cellSize: number): number;
  /** Whether a non-negative offset from the center is inside the cell. */
  containsOffset(cellSize: number, dx: number, dy: number): boolean;
}

const BADGE_INSET_PX = 1;
const HEX_BADGE_OFFSET = 0.46;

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
  textArea: (cellSize) => ({ width: cellSize * 0.8, height: cellSize * 0.66 }),
  badgeAnchor: (view, { x, y }) => {
    const size = view.cellSize;
    return {
      x: view.x + (x + 1) * size - BADGE_INSET_PX,
      y: view.y + (y + 1) * size - BADGE_INSET_PX,
    };
  },
  maxBadgeWidth: (cellSize) => cellSize * 0.72,
  containsOffset: (cellSize, dx, dy) => dx < cellSize / 2 && dy < cellSize / 2,
};

const SQRT3 = Math.sqrt(3);

// Edge order is shared with wall glyphs. Transpose the offsets for flat hexes.
const hexOffsets = Array.from({ length: 6 }, (_, i) => {
  const angle = (Math.PI / 180) * (60 * i - 30);
  return { x: Math.cos(angle), y: Math.sin(angle) };
});
const flatHexOffsets = hexOffsets.map(transposePoint);

const hexCorners = (center: Pixel, size: number, offsets: readonly Pixel[]) => {
  const radius = size / SQRT3;
  return offsets.map(({ x, y }) => ({ x: center.x + radius * x, y: center.y + radius * y }));
};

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
  corners: (view, cell) => hexCorners(hexLayout.center(view, cell), view.cellSize, hexOffsets),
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
  textArea: (cellSize) => ({ width: cellSize * 0.74, height: cellSize * 0.6 }),
  badgeAnchor: (view, cell) => {
    const center = hexLayout.center(view, cell);
    return {
      x: center.x + view.cellSize * HEX_BADGE_OFFSET,
      y: center.y + view.cellSize * HEX_BADGE_OFFSET,
    };
  },
  maxBadgeWidth: (cellSize) => cellSize * 0.56,
  containsOffset: (cellSize, dx, dy) => dx < cellSize / 2 && dx + SQRT3 * dy < cellSize,
};

const transposeView = ({ cellSize, x, y }: View): View => ({ cellSize, x: y, y: x });

const flatHexLayout: Layout = {
  cellAt: (view, px, py) => transposePoint(hexLayout.cellAt(transposeView(view), py, px)),
  center: (view, cell) =>
    transposePoint(hexLayout.center(transposeView(view), transposePoint(cell))),
  corners: (view, cell) =>
    hexCorners(flatHexLayout.center(view, cell), view.cellSize, flatHexOffsets),
  lineBox: () => null,
  edgeNeighbors: (cell) => neighbors('flat-hex', cell),
  mapSize: (map, cellSize) => {
    const { width, height } = hexLayout.mapSize(transposeDimensions(map), cellSize);
    return { width: height, height: width };
  },
  visibleRange: (map, view, width, height) => {
    const { x0, y0, x1, y1 } = hexLayout.visibleRange(
      transposeDimensions(map),
      transposeView(view),
      height,
      width,
    );
    return { x0: y0, y0: x0, x1: y1, y1: x1 };
  },
  textArea: (cellSize) => hexLayout.textArea(cellSize),
  badgeAnchor: (view, cell) => {
    const center = flatHexLayout.center(view, cell);
    return {
      x: center.x + view.cellSize * HEX_BADGE_OFFSET,
      y: center.y + view.cellSize * HEX_BADGE_OFFSET,
    };
  },
  maxBadgeWidth: (cellSize) => hexLayout.maxBadgeWidth(cellSize),
  containsOffset: (cellSize, dx, dy) => hexLayout.containsOffset(cellSize, dy, dx),
};

export const layoutFor = (map: Pick<GridMap, 'grid'>): Layout => {
  switch (map.grid) {
    case 'square':
      return squareLayout;
    case 'hex':
      return hexLayout;
    case 'flat-hex':
      return flatHexLayout;
  }
};

export const cssTranslate = (x: number, y: number): string => `translate3d(${x}px, ${y}px, 0)`;

export const boundsOfPoints = (points: Iterable<Pixel>): Area => {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
};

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
    if (layout.containsOffset(view.cellSize, dx, dy)) return true;
  }
  return false;
};
