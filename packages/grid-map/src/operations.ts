import { ChangeSet, type Command } from './command';
import {
  type Cell,
  type GridMap,
  type LayerId,
  type Point,
  cellKey,
  isInside,
  parseCellKey,
} from './model';
import { distance, translate } from './geometry';
import { type Selection, selectionBounds, translateSelection } from './selection';

/** Fields to overwrite on a cell. Missing fields keep their current value. */
export interface CellPatch {
  readonly text?: string;
  readonly fg?: Cell['fg'];
  readonly bg?: Cell['bg'];
}

export const patchCell = (cell: Cell | null, patch: CellPatch): Cell => ({
  text: patch.text ?? cell?.text ?? '',
  fg: patch.fg !== undefined ? patch.fg : (cell?.fg ?? null),
  bg: patch.bg !== undefined ? patch.bg : (cell?.bg ?? null),
});

export const MIN_BRUSH_SIZE = 1;
export const MAX_BRUSH_SIZE = 9;

/**
 * The cells a brush of `size` covers around `center`, clipped to the map.
 * Square maps: a `size`×`size` square. Hex maps: every cell within `size - 1` steps.
 */
export const brushFootprint = (map: GridMap, center: Point, size: number): Point[] => {
  const points: Point[] = [];
  if (map.grid === 'hex') {
    const radius = size - 1;
    // Odd-r rows shift by half a cell, so scan one extra column each side.
    for (let y = center.y - radius; y <= center.y + radius; y++) {
      for (let x = center.x - radius - 1; x <= center.x + radius + 1; x++) {
        if (isInside(map, x, y) && distance('hex', center, { x, y }) <= radius) {
          points.push({ x, y });
        }
      }
    }
    return points;
  }
  const before = Math.floor((size - 1) / 2);
  for (let dy = -before; dy < size - before; dy++) {
    for (let dx = -before; dx < size - before; dx++) {
      const x = center.x + dx;
      const y = center.y + dy;
      if (isInside(map, x, y)) points.push({ x, y });
    }
  }
  return points;
};

const selectedPoints = (selection: Selection): Point[] => [...selection].map(parseCellKey);

/** Apply a patch to every selected cell, e.g. fill the selection with a color. */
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
  layers: readonly LayerId[],
  selection: Selection,
): Command | null => {
  const changes = new ChangeSet(map);
  for (const { x, y } of selectedPoints(selection)) {
    for (const layer of layers) changes.set(layer, x, y, null);
  }
  return changes.toCommand('clear');
};

export interface MoveResult {
  readonly command: Command | null;
  readonly selection: Selection;
}

/**
 * Move or copy the selected cells of one layer by the displacement from one cell to another.
 *
 * Recorded as plain cell changes: the sources are cleared (unless copying) and the
 * targets are set to the source content. Empty selected cells are transparent: they do not
 * overwrite what is under them. Cells moved outside the map are dropped.
 */
export const moveSelection = (
  map: GridMap,
  layer: LayerId,
  selection: Selection,
  from: Point,
  to: Point,
  copy: boolean,
): MoveResult => {
  if (from.x === to.x && from.y === to.y) return { command: null, selection };
  const sources = selectedPoints(selection).map((point) => ({
    point,
    cell: map.layers[layer][cellKey(point.x, point.y)] ?? null,
  }));
  const changes = new ChangeSet(map);
  if (!copy) {
    for (const { point } of sources) changes.set(layer, point.x, point.y, null);
  }
  for (const { point, cell } of sources) {
    if (cell == null) continue;
    const target = translate(map.grid, point, from, to);
    if (isInside(map, target.x, target.y)) changes.set(layer, target.x, target.y, cell);
  }
  return {
    command: changes.toCommand(copy ? 'copy' : 'move'),
    selection: translateSelection(map, selection, from, to),
  };
};

/**
 * Copy the selected cells of one layer next to themselves, so that the copy can be dragged into
 * place. The copy goes to the right of the selection, or below, left, or above when it does not
 * fit. The selection follows the copy.
 */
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
  const fits = (offset: Point) =>
    translateSelection(map, selection, origin, offset).size === selection.size;
  const offset = offsets.find(fits) ?? offsets[0]!;
  return moveSelection(map, layer, selection, origin, offset, true);
};
