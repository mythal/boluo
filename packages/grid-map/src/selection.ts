import { neighbors, translate } from './geometry';
import {
  type CellKey,
  type GridMap,
  type LayerId,
  type Point,
  cellEquals,
  cellKey,
  getCell,
  isInside,
  parseCellKey,
} from './model';

export type Selection = ReadonlySet<CellKey>;

export const emptySelection: Selection = new Set();

/**
 * How a new selection combines with the current one.
 * Plain: replace. Ctrl: add. Shift: subtract. Ctrl+Shift: XOR.
 */
export type SelectionMode = 'replace' | 'add' | 'subtract' | 'xor';

export const selectionModeFromModifiers = (ctrl: boolean, shift: boolean): SelectionMode => {
  if (ctrl && shift) return 'xor';
  if (ctrl) return 'add';
  if (shift) return 'subtract';
  return 'replace';
};

/** All cells in the rectangle spanned by two corners, clipped to the map. */
export const rectSelection = (map: GridMap, a: Point, b: Point): Selection => {
  const x0 = Math.max(0, Math.min(a.x, b.x));
  const x1 = Math.min(map.width - 1, Math.max(a.x, b.x));
  const y0 = Math.max(0, Math.min(a.y, b.y));
  const y1 = Math.min(map.height - 1, Math.max(a.y, b.y));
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

/**
 * Cells on `layer` with the same content as the cell at `origin`.
 * With `contiguous`, only cells connected to it through shared edges are included.
 */
export const selectSimilar = (
  map: GridMap,
  layer: LayerId,
  origin: Point,
  contiguous: boolean,
): Selection => {
  if (!isInside(map, origin.x, origin.y)) return emptySelection;
  const target = getCell(map, layer, origin.x, origin.y);
  const matches = (x: number, y: number) => cellEquals(getCell(map, layer, x, y), target);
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

/** Apply the displacement between two cells to a selection, dropping cells that leave the map. */
export const translateSelection = (
  map: GridMap,
  selection: Selection,
  from: Point,
  to: Point,
): Selection => {
  const result = new Set<CellKey>();
  for (const key of selection) {
    const target = translate(map.grid, parseCellKey(key), from, to);
    if (isInside(map, target.x, target.y)) result.add(cellKey(target.x, target.y));
  }
  return result;
};

export interface Bounds {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export const selectionBounds = (selection: Selection): Bounds | null => {
  let bounds: Bounds | null = null;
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
