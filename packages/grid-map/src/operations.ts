import { makeId } from '@boluo/utils/id';
import { ChangeSet, type Command, type CommandKind, type LayerOp, resolveLayerOp } from './command';
import {
  type Cell,
  type CellKey,
  DEFAULT_MASK_COLOR,
  type GridMap,
  type Layer,
  type LayerIcon,
  type LayerId,
  type LayerKind,
  type LayerMetaPatch,
  type LayerName,
  MAX_LAYERS,
  type MapDimensions,
  type Point,
  cellKey,
  findLayer,
  isInside,
  isLayerViewable,
  isMaskedAbove,
  isValidMapDimension,
  layerNameEquals,
  normalizeLayerDescription,
  normalizeLayerName,
  parseCellKey,
  snapshotLayerMeta,
} from './model';
import { type Facing } from './facing';
import { distance, translate, transposeDimensions, transposePoint } from './geometry';
import { type Selection, selectionBounds } from './selection';
import { editsFacingAsText, isWallText, normalizeText, setCellFacing, splitCellText } from './text';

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
  gmMode: boolean,
): Command | null => {
  const changes = new ChangeSet(map);
  for (const { x, y } of selectedPoints(selection)) {
    if (isMaskedAbove(map.layers, layer, x, y, gmMode)) continue;
    changes.set(layer, x, y, patchCell(changes.get(layer, x, y), patch));
  }
  return changes.toCommand('fill');
};

export const clearSelection = (
  map: GridMap,
  layer: LayerId,
  selection: Selection,
  gmMode: boolean,
): Command | null => {
  const changes = new ChangeSet(map);
  for (const { x, y } of selectedPoints(selection)) {
    if (isMaskedAbove(map.layers, layer, x, y, gmMode)) continue;
    changes.set(layer, x, y, null);
  }
  return changes.toCommand('clear');
};

export const updateCellsText = (
  map: GridMap,
  layerId: LayerId,
  points: readonly Point[],
  text: string,
  gmMode: boolean,
): Command | null => {
  const layer = findLayer(map, layerId);
  if (layer == null || !isLayerViewable(layer, gmMode)) return null;
  const changes = new ChangeSet(map);
  const nextText = normalizeText(text);
  const nextFacing = splitCellText(nextText, map.grid).facing;
  for (const { x, y } of points) {
    if (!isInside(map, x, y) || isMaskedAbove(map.layers, layerId, x, y, gmMode)) continue;
    const current = changes.get(layerId, x, y);
    // The editor left out a facing it did not show, so the text cannot have removed it.
    const preservedFacing =
      nextFacing == null &&
      nextText !== '' &&
      current != null &&
      !editsFacingAsText(current.text, map.grid)
        ? splitCellText(current.text, map.grid).facing
        : null;
    const resolvedText =
      preservedFacing != null ? setCellFacing(nextText, preservedFacing, map.grid) : nextText;
    changes.set(layerId, x, y, patchCell(current, { text: resolvedText }));
  }
  return changes.toCommand('text');
};

export interface FacingTarget {
  readonly layer: LayerId;
  readonly point: Point;
}

export const updateCellsFacing = (
  map: GridMap,
  targets: readonly FacingTarget[],
  facing: Facing | null,
  gmMode: boolean,
): Command | null => {
  const changes = new ChangeSet(map);
  for (const { layer: layerId, point } of targets) {
    const layer = findLayer(map, layerId);
    if (layer == null || layer.kind === 'mask' || !isLayerViewable(layer, gmMode)) continue;
    const { x, y } = point;
    if (!isInside(map, x, y) || isMaskedAbove(map.layers, layerId, x, y, gmMode)) continue;
    const current = changes.get(layerId, x, y);
    if (current != null && isWallText(current.text)) continue;
    const nextText = setCellFacing(current?.text ?? '', facing, map.grid);
    changes.set(layerId, x, y, patchCell(current, { text: nextText }));
  }
  return changes.toCommand('facing');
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
  layer: LayerId | readonly LayerId[],
  selection: Selection,
  from: Point,
  to: Point,
  copy: boolean,
  gmMode: boolean,
): MoveResult => {
  if (from.x === to.x && from.y === to.y) return { command: null, selection };
  const layers = typeof layer === 'string' ? [layer] : layer;
  const occupied: { layerId: LayerId; source: Point; target: Point | null; cell: Cell }[] = [];
  for (const layerId of layers) {
    const layerObj = findLayer(map, layerId);
    if (layerObj == null || !isLayerViewable(layerObj, gmMode)) continue;
    let blocked = false;
    const collect = (key: CellKey, cell: Cell) => {
      const source = parseCellKey(key);
      if (isMaskedAbove(map.layers, layerId, source.x, source.y, gmMode)) return;
      const target = destinationWithinMap(map, source, from, to);
      if (target != null && isMaskedAbove(map.layers, layerId, target.x, target.y, gmMode)) {
        blocked = true;
        return;
      }
      occupied.push({ layerId, source, target, cell });
    };
    if (selection.size <= 256) {
      for (const key of selection) {
        const cell = layerObj.cells[key];
        if (cell != null) collect(key, cell);
        if (blocked) return { command: null, selection };
      }
    } else {
      for (const key in layerObj.cells) {
        if (!selection.has(key)) continue;
        const cell = layerObj.cells[key];
        if (cell != null) collect(key, cell);
        if (blocked) return { command: null, selection };
      }
    }
  }
  const changes = new ChangeSet(map);
  if (!copy) {
    for (const { layerId, source } of occupied) changes.set(layerId, source.x, source.y, null);
  }
  const moved = new Set<CellKey>();
  for (const { layerId, target, cell } of occupied) {
    if (target == null) continue;
    changes.set(layerId, target.x, target.y, cell);
    moved.add(cellKey(target.x, target.y));
  }
  const command = changes.toCommand(copy ? 'copy' : 'move');
  return {
    command,
    selection: moved.size > 0 || command != null ? moved : selection,
  };
};

export const duplicateSelection = (
  map: GridMap,
  layer: LayerId,
  selection: Selection,
  gmMode: boolean,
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
  for (const offset of offsets) {
    if (!points.every((point) => destinationWithinMap(map, point, origin, offset) != null)) {
      continue;
    }
    const result = moveSelection(map, layer, selection, origin, offset, true, gmMode);
    if (result.command != null || result.selection !== selection) return result;
  }
  return { command: null, selection };
};

export const moveSelectionToLayer = (
  map: GridMap,
  fromLayer: LayerId,
  toLayer: LayerId,
  selection: Selection,
  gmMode: boolean,
): Command | null => {
  if (fromLayer === toLayer || selection.size === 0) return null;
  const sourceLayer = findLayer(map, fromLayer);
  const targetLayer = findLayer(map, toLayer);
  if (
    sourceLayer == null ||
    targetLayer == null ||
    !isLayerViewable(sourceLayer, gmMode) ||
    !isLayerViewable(targetLayer, gmMode) ||
    (!gmMode && targetLayer.kind === 'mask')
  ) {
    return null;
  }
  const changes = new ChangeSet(map);
  for (const key of selection) {
    const cell = sourceLayer.cells[key];
    if (cell == null) continue;
    const { x, y } = parseCellKey(key);
    if (
      isMaskedAbove(map.layers, fromLayer, x, y, gmMode) ||
      isMaskedAbove(map.layers, toLayer, x, y, gmMode)
    ) {
      continue;
    }
    changes.set(fromLayer, x, y, null);
    changes.set(toLayer, x, y, cell);
  }
  return changes.toCommand('move');
};

const layerCommand = (map: GridMap, kind: CommandKind, op: LayerOp): Command | null => {
  const layerOp = resolveLayerOp(map, op);
  return layerOp == null ? null : { kind, changes: [], layerOp };
};

const filledMaskCells = (map: MapDimensions): Record<CellKey, Cell> => {
  const cell: Cell = { text: '', badge: '', fg: null, bg: DEFAULT_MASK_COLOR };
  const cells: Record<CellKey, Cell> = {};
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      cells[cellKey(x, y)] = cell;
    }
  }
  return cells;
};

export interface CreateLayerOptions {
  readonly kind: LayerKind;
  readonly name: LayerName;
  readonly afterLayerId?: LayerId;
  readonly icon?: LayerIcon | null;
  readonly description?: string;
  readonly fillMask?: boolean;
}

export const createLayerCommand = (
  map: GridMap,
  options: CreateLayerOptions,
): { readonly command: Command; readonly layerId: LayerId } | null => {
  if (map.layers.length >= MAX_LAYERS) return null;
  const name = normalizeLayerName(options.name);
  if (name == null) return null;
  const afterIndex =
    options.afterLayerId == null
      ? -1
      : map.layers.findIndex((layer) => layer.id === options.afterLayerId);
  const index = afterIndex >= 0 ? afterIndex + 1 : map.layers.length;
  const id = `layer-${makeId()}`;
  const shouldFillMask = options.kind === 'mask' && options.fillMask !== false;
  const layer: Layer = {
    id,
    name,
    kind: options.kind,
    icon: options.icon ?? null,
    description: normalizeLayerDescription(options.description ?? ''),
    cells: shouldFillMask ? filledMaskCells(map) : {},
  };
  return {
    command: { kind: 'addLayer', changes: [], layerOp: { type: 'add', layer, index } },
    layerId: id,
  };
};

export const removeLayerCommand = (map: GridMap, layerId: LayerId): Command | null => {
  const index = map.layers.findIndex((layer) => layer.id === layerId);
  const layer = map.layers[index];
  return layer == null ? null : layerCommand(map, 'removeLayer', { type: 'remove', layer, index });
};

export const canRemoveLayer = (map: GridMap, layerId: LayerId): boolean =>
  removeLayerCommand(map, layerId) != null;

export const updateLayerCommand = (
  map: GridMap,
  layerId: LayerId,
  patch: LayerMetaPatch,
): Command | null => {
  const layer = findLayer(map, layerId);
  if (layer == null) return null;
  const name = normalizeLayerName(patch.name ?? layer.name);
  if (name == null) return null;
  const { kind = layer.kind, icon = layer.icon } = patch;
  const description = normalizeLayerDescription(patch.description ?? layer.description);
  const after: LayerMetaPatch = {
    ...(!layerNameEquals(name, layer.name) && { name }),
    ...(kind !== layer.kind && { kind }),
    ...(icon !== layer.icon && { icon }),
    ...(description !== layer.description && { description }),
  };
  if (Object.keys(after).length === 0) return null;
  const before = snapshotLayerMeta(layer, after);
  return layerCommand(map, 'updateLayer', { type: 'update', id: layerId, before, after });
};

export const canSetLayerKind = (map: GridMap, layerId: LayerId, kind: LayerKind): boolean => {
  const layer = findLayer(map, layerId);
  if (layer == null) return false;
  return layer.kind === kind || updateLayerCommand(map, layerId, { kind }) != null;
};

export const reorderLayerCommand = (
  map: GridMap,
  layerId: LayerId,
  toIndex: number,
): Command | null => {
  const from = map.layers.findIndex((layer) => layer.id === layerId);
  return layerCommand(map, 'moveLayer', { type: 'move', id: layerId, from, to: toIndex });
};

export const setDefaultLayerCommand = (map: GridMap, layerId: LayerId): Command | null =>
  findLayer(map, layerId) == null
    ? null
    : layerCommand(map, 'setDefaultLayer', {
        type: 'setDefault',
        before: map.defaultLayer,
        after: layerId,
      });

export type ResizeAnchorX = 'left' | 'center' | 'right';
export type ResizeAnchorY = 'top' | 'center' | 'bottom';

export interface ResizeAnchor {
  readonly x: ResizeAnchorX;
  readonly y: ResizeAnchorY;
}

export const DEFAULT_RESIZE_ANCHOR: ResizeAnchor = { x: 'left', y: 'top' };

const axisOffset = (delta: number, anchor: 'start' | 'center' | 'end'): number => {
  switch (anchor) {
    case 'start':
      return 0;
    case 'center':
      return Math.floor(delta / 2);
    case 'end':
      return delta;
  }
};

const snapEven = (value: number): number =>
  value % 2 === 0 ? value : value > 0 ? value - 1 : value + 1;

export const resizeOffset = (
  map: Pick<GridMap, 'grid' | 'width' | 'height'>,
  width: number,
  height: number,
  anchor: ResizeAnchor = DEFAULT_RESIZE_ANCHOR,
): { readonly dx: number; readonly dy: number } => {
  const xAnchor = anchor.x === 'left' ? 'start' : anchor.x === 'right' ? 'end' : 'center';
  const yAnchor = anchor.y === 'top' ? 'start' : anchor.y === 'bottom' ? 'end' : 'center';
  let dx = axisOffset(width - map.width, xAnchor);
  let dy = axisOffset(height - map.height, yAnchor);
  // Keep hex parity intact so existing cells do not zig-zag by half a cell.
  if (map.grid === 'hex') dy = snapEven(dy);
  if (map.grid === 'flat-hex') dx = snapEven(dx);
  return { dx, dy };
};

export const countCroppedCells = (
  map: GridMap,
  width: number,
  height: number,
  anchor: ResizeAnchor = DEFAULT_RESIZE_ANCHOR,
): number => {
  const { dx, dy } = resizeOffset(map, width, height, anchor);
  const next: MapDimensions = { width, height };
  const cropped = new Set<CellKey>();
  for (const layer of map.layers) {
    for (const key of Object.keys(layer.cells)) {
      const { x, y } = parseCellKey(key);
      if (!isInside(next, x + dx, y + dy)) cropped.add(key);
    }
  }
  return cropped.size;
};

export const resizeGridMap = (
  map: GridMap,
  width: number,
  height: number,
  anchor: ResizeAnchor = DEFAULT_RESIZE_ANCHOR,
): GridMap => {
  if (!isValidMapDimension(width) || !isValidMapDimension(height)) {
    throw new RangeError(`Invalid map size: ${width}x${height}`);
  }
  if (width === map.width && height === map.height) return map;
  const { dx, dy } = resizeOffset(map, width, height, anchor);
  const next: MapDimensions = { width, height };
  const layers: Layer[] = map.layers.map((layer) => {
    const cells: Record<CellKey, Cell> = {};
    for (const [key, cell] of Object.entries(layer.cells)) {
      const { x, y } = parseCellKey(key);
      const nx = x + dx;
      const ny = y + dy;
      if (isInside(next, nx, ny)) {
        cells[cellKey(nx, ny)] = cell;
      }
    }
    return { ...layer, cells };
  });
  return { ...map, width, height, layers };
};
