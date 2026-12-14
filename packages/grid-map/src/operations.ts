import { ChangeSet, type Command } from './command';
import {
  type Cell,
  type CellKey,
  type GridMap,
  type LayerId,
  type MapDimensions,
  type Point,
  cellKey,
  getCell,
  isInside,
  parseCellKey,
} from './model';
import { distance, translate, transposeDimensions, transposePoint } from './geometry';
import { type Selection, selectionBounds } from './selection';

export interface CellPatch {
  readonly text?: string;
  readonly badge?: string;
  readonly fg?: Cell['fg'];
  readonly bg?: Cell['bg'];
}

export const patchCell = (cell: Cell | null, patch: CellPatch): Cell => ({
  text: patch.text ?? cell?.text ?? '',
  badge: patch.badge ?? cell?.badge ?? '',
  fg: patch.fg !== undefined ? patch.fg : (cell?.fg ?? null),
  bg: patch.bg !== undefined ? patch.bg : (cell?.bg ?? null),
});

export type BrushShape = 'grid' | 'circle';

export const MIN_BRUSH_SIZE = 1;
export const MAX_BRUSH_SIZE = 9;

export const brushFootprint = (
  map: GridMap,
  center: Point,
  size: number,
  shape: BrushShape = 'grid',
): Point[] => {
  switch (map.grid) {
    case 'hex':
      return hexFootprint(map, center, size, shape);
    case 'flat-hex':
      return hexFootprint(transposeDimensions(map), transposePoint(center), size, shape).map(
        transposePoint,
      );
    case 'square':
      return squareFootprint(map, center, size, shape);
  }
};

/** On a pointy-top hex map. */
const hexFootprint = (
  map: MapDimensions,
  center: Point,
  size: number,
  shape: BrushShape,
): Point[] => {
  const points: Point[] = [];
  const radius = size - 1;
  const reach = shape === 'circle' ? Math.floor(((size - 0.5) * 2) / Math.sqrt(3)) : radius;
  for (let y = center.y - reach; y <= center.y + reach; y++) {
    for (let x = center.x - radius - 1; x <= center.x + radius + 1; x++) {
      if (!isInside(map, x, y)) continue;
      if (shape === 'circle') {
        // Odd rows are staggered by half a cell, with row spacing sqrt(3)/2.
        const dx = x - center.x + ((y & 1) - (center.y & 1)) / 2;
        const dy = y - center.y;
        if (dx * dx + 0.75 * dy * dy > (size - 0.5) ** 2) continue;
      } else if (distance('hex', center, { x, y }) > radius) continue;
      points.push({ x, y });
    }
  }
  return points;
};

const squareFootprint = (
  map: MapDimensions,
  center: Point,
  size: number,
  shape: BrushShape,
): Point[] => {
  const points: Point[] = [];
  const before = Math.floor((size - 1) / 2);
  const offset = size % 2 === 0 ? 0.5 : 0;
  // At diameter three, including the corner centers would give a solid square.
  const radius = size === 3 ? 1 : size / 2;
  for (let dy = -before; dy < size - before; dy++) {
    for (let dx = -before; dx < size - before; dx++) {
      if (shape === 'circle' && (dx - offset) ** 2 + (dy - offset) ** 2 > radius ** 2) continue;
      const x = center.x + dx;
      const y = center.y + dy;
      if (isInside(map, x, y)) points.push({ x, y });
    }
  }
  return points;
};

const selectedPoints = (selection: Selection): Point[] => [...selection].map(parseCellKey);

export const fillSelection = (
  map: GridMap,
  layer: LayerId,
  selection: Selection,
  patch: CellPatch,
): Command | null => {
  const changes = new ChangeSet(map);
  for (const { x, y } of selectedPoints(selection)) {
    changes.set(layer, x, y, patchCell(changes.get(layer, x, y), patch));
  }
  return changes.toCommand('fill');
};

export const clearSelection = (
  map: GridMap,
  layer: LayerId,
  selection: Selection,
): Command | null => {
  const changes = new ChangeSet(map);
  for (const { x, y } of selectedPoints(selection)) changes.set(layer, x, y, null);
  return changes.toCommand('clear');
};

export interface MoveResult {
  readonly command: Command | null;
  readonly selection: Selection;
}

const destinationWithinMap = (map: GridMap, point: Point, from: Point, to: Point): Point | null => {
  const target = translate(map.grid, point, from, to);
  return isInside(map, target.x, target.y) ? target : null;
};

/** Empty selected cells are transparent: they do not overwrite what is under them. */
export const moveSelection = (
  map: GridMap,
  layer: LayerId,
  selection: Selection,
  from: Point,
  to: Point,
  copy: boolean,
): MoveResult => {
  if (from.x === to.x && from.y === to.y) return { command: null, selection };
  const sources = selectedPoints(selection);
  const changes = new ChangeSet(map);
  if (!copy) {
    for (const { x, y } of sources) changes.set(layer, x, y, null);
  }
  const moved = new Set<CellKey>();
  for (const source of sources) {
    const target = destinationWithinMap(map, source, from, to);
    if (target == null) continue;
    moved.add(cellKey(target.x, target.y));
    const cell = getCell(map, layer, source.x, source.y);
    if (cell != null) changes.set(layer, target.x, target.y, cell);
  }
  return {
    command: changes.toCommand(copy ? 'copy' : 'move'),
    selection: moved,
  };
};

export const duplicateSelection = (
  map: GridMap,
  layer: LayerId,
  selection: Selection,
): MoveResult => {
  const bounds = selectionBounds(selection);
  if (bounds == null) return { command: null, selection };
  const width = bounds.x1 - bounds.x0 + 1;
  const height = bounds.y1 - bounds.y0 + 1;
  const origin = { x: 0, y: 0 };
  const offsets: Point[] = [
    { x: width, y: 0 },
    { x: 0, y: height },
    { x: -width, y: 0 },
    { x: 0, y: -height },
  ];
  const points = selectedPoints(selection);
  const offset = offsets.find((offset) =>
    points.every((point) => destinationWithinMap(map, point, origin, offset) != null),
  );
  if (offset == null) return { command: null, selection };
  return moveSelection(map, layer, selection, origin, offset, true);
};
