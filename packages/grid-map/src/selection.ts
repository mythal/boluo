import { neighbors } from './geometry';
import {
  type CellKey,
  type CellRange,
  type GridMap,
  type LayerId,
  type Point,
  cellEquals,
  cellKey,
  clipCellRange,
  getCell,
  isInside,
  isMaskedAbove,
  parseCellKey,
} from './model';

export type Selection = ReadonlySet<CellKey>;

export const emptySelection: Selection = new Set();

export const SELECTION_MODES = ['replace', 'add', 'subtract', 'xor'] as const;

export type SelectionMode = (typeof SELECTION_MODES)[number];

export const selectionModeFromModifiers = (shift: boolean, alt: boolean): SelectionMode => {
  if (shift && alt) return 'xor';
  if (shift) return 'add';
  if (alt) return 'subtract';
  return 'replace';
};

export const rectSelection = (map: GridMap, a: Point, b: Point): Selection => {
  const { x0, y0, x1, y1 } = clipCellRange(map, {
    x0: Math.min(a.x, b.x),
    y0: Math.min(a.y, b.y),
    x1: Math.max(a.x, b.x),
    y1: Math.max(a.y, b.y),
  });
  const selection = new Set<CellKey>();
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      selection.add(cellKey(x, y));
    }
  }
  return selection;
};

export const selectAll = (map: GridMap): Selection =>
  rectSelection(map, { x: 0, y: 0 }, { x: map.width - 1, y: map.height - 1 });

export const combineSelection = (
  current: Selection,
  next: Selection,
  mode: SelectionMode,
): Selection => {
  switch (mode) {
    case 'replace':
      return next;
    case 'add':
      return new Set([...current, ...next]);
    case 'subtract':
      return new Set([...current].filter((key) => !next.has(key)));
    case 'xor': {
      const result = new Set(current);
      for (const key of next) {
        if (result.has(key)) result.delete(key);
        else result.add(key);
      }
      return result;
    }
  }
};

export const selectSimilar = (
  map: GridMap,
  layer: LayerId,
  origin: Point,
  contiguous: boolean,
  gmMode: boolean,
): Selection => {
  if (!isInside(map, origin.x, origin.y)) return emptySelection;
  if (isMaskedAbove(map.layers, layer, origin.x, origin.y, gmMode)) return emptySelection;
  const target = getCell(map, layer, origin.x, origin.y);
  const matches = (x: number, y: number) =>
    !isMaskedAbove(map.layers, layer, x, y, gmMode) &&
    cellEquals(getCell(map, layer, x, y), target);
  const selection = new Set<CellKey>();
  if (!contiguous) {
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (matches(x, y)) selection.add(cellKey(x, y));
      }
    }
    return selection;
  }
  const stack: Point[] = [origin];
  selection.add(cellKey(origin.x, origin.y));
  while (stack.length > 0) {
    const { x, y } = stack.pop()!;
    for (const { x: nx, y: ny } of neighbors(map.grid, { x, y })) {
      const key = cellKey(nx, ny);
      if (selection.has(key) || !isInside(map, nx, ny) || !matches(nx, ny)) continue;
      selection.add(key);
      stack.push({ x: nx, y: ny });
    }
  }
  return selection;
};

export const selectionBounds = (selection: Selection): CellRange | null => {
  let bounds: CellRange | null = null;
  for (const key of selection) {
    const { x, y } = parseCellKey(key);
    bounds =
      bounds == null
        ? { x0: x, y0: y, x1: x, y1: y }
        : {
            x0: Math.min(bounds.x0, x),
            y0: Math.min(bounds.y0, y),
            x1: Math.max(bounds.x1, x),
            y1: Math.max(bounds.y1, y),
          };
  }
  return bounds;
};
