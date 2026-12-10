// Not the storage format: the persisted payload is a separate encoding of this model.

import { type GridKind } from './geometry';
import { isSingleEmoji } from './text';

export const PRESET_LAYERS = ['terrain', 'object', 'effect', 'creature', 'overlay'] as const;

export type PresetLayer = (typeof PRESET_LAYERS)[number];

/** Preset layers use their preset name as id; added layers need a new unique id. */
export type LayerId = string;

export type LayerName =
  | { readonly kind: 'preset'; readonly preset: PresetLayer }
  | { readonly kind: 'custom'; readonly text: string };

/** A color in `#rrggbb` form. */
export type Color = string;

export interface Cell {
  readonly text: string;
  readonly badge: string;
  /** `null` means the default text color. Always `null` when `text` is empty or an emoji. */
  readonly fg: Color | null;
  /** `null` means transparent. */
  readonly bg: Color | null;
}

export type CellKey = string;

export type LayerCells = Readonly<Record<CellKey, Cell>>;

export interface Layer {
  readonly id: LayerId;
  readonly name: LayerName;
  readonly cells: LayerCells;
}

export interface GridMap {
  readonly grid: GridKind;
  readonly width: number;
  readonly height: number;
  /** Bottom to top. Ids are unique, and there is at least one layer. */
  readonly layers: readonly Layer[];
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface CellRange {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export const MAX_MAP_SIZE = 100;

export const isValidMapDimension = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_MAP_SIZE;

export const cellKey = (x: number, y: number): CellKey => `${x},${y}`;

export const parseCellKey = (key: CellKey): Point => {
  const comma = key.indexOf(',');
  return { x: Number(key.slice(0, comma)), y: Number(key.slice(comma + 1)) };
};

export const createGridMap = (
  width: number,
  height: number,
  grid: GridKind = 'square',
): GridMap => {
  if (!isValidMapDimension(width) || !isValidMapDimension(height)) {
    throw new RangeError(`Invalid map size: ${width}x${height}`);
  }
  const layers = PRESET_LAYERS.map((preset): Layer => ({
    id: preset,
    name: { kind: 'preset', preset },
    cells: {},
  }));
  return { grid, width, height, layers };
};

export const isInside = (map: GridMap, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < map.width && y < map.height;

export const clipCellRange = (map: GridMap, range: CellRange): CellRange => ({
  x0: Math.max(0, range.x0),
  y0: Math.max(0, range.y0),
  x1: Math.min(map.width - 1, range.x1),
  y1: Math.min(map.height - 1, range.y1),
});

export const normalizeCell = (cell: Cell | null): Cell | null => {
  if (cell == null) return null;
  const colored = cell.fg == null || (cell.text !== '' && !isSingleEmoji(cell.text));
  const normalized = colored ? cell : { ...cell, fg: null };
  const empty = normalized.text === '' && normalized.badge === '' && normalized.bg == null;
  return empty && normalized.fg == null ? null : normalized;
};

/** Compares normalized cells. */
export const cellEquals = (a: Cell | null, b: Cell | null): boolean =>
  a == null || b == null
    ? a === b
    : a.text === b.text && a.badge === b.badge && a.fg === b.fg && a.bg === b.bg;

const layerNameEquals = (a: LayerName, b: LayerName): boolean =>
  a.kind === 'preset'
    ? b.kind === 'preset' && a.preset === b.preset
    : b.kind === 'custom' && a.text === b.text;

const layerEquals = (a: Layer, b: Layer): boolean => {
  if (a === b) return true;
  if (a.id !== b.id || !layerNameEquals(a.name, b.name)) return false;
  if (a.cells === b.cells) return true;
  const cells = Object.entries(a.cells);
  return (
    cells.length === Object.keys(b.cells).length &&
    cells.every(([key, cell]) => cellEquals(cell, b.cells[key] ?? null))
  );
};

export const gridMapEquals = (a: GridMap, b: GridMap): boolean =>
  a === b ||
  (a.grid === b.grid &&
    a.width === b.width &&
    a.height === b.height &&
    a.layers.length === b.layers.length &&
    a.layers.every((layer, index) => {
      const other = b.layers[index];
      return other != null && layerEquals(layer, other);
    }));

export const findLayer = (map: GridMap, id: LayerId): Layer | undefined =>
  map.layers.find((layer) => layer.id === id);

export const getLayer = (map: GridMap, id: LayerId): Layer => {
  const layer = findLayer(map, id);
  if (layer == null) throw new Error(`No layer ${id}`);
  return layer;
};

export const getCell = (map: GridMap, layer: LayerId, x: number, y: number): Cell | null =>
  getLayer(map, layer).cells[cellKey(x, y)] ?? null;

export const topmostLayerAt = (layers: readonly Layer[], x: number, y: number): Layer | null => {
  const key = cellKey(x, y);
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i]!;
    if (layer.cells[key] != null) return layer;
  }
  return null;
};

interface VisiblePart<T> {
  readonly value: T;
  readonly layer: LayerId;
}

export interface VisibleCellParts {
  readonly text: VisiblePart<Pick<Cell, 'text' | 'fg'>> | null;
  readonly badge: VisiblePart<string> | null;
  readonly bg: VisiblePart<Color> | null;
}

export const getVisibleCellParts = (
  layers: readonly Layer[],
  x: number,
  y: number,
): VisibleCellParts | null => {
  const key = cellKey(x, y);
  let text: VisibleCellParts['text'] = null;
  let badge: VisibleCellParts['badge'] = null;
  let bg: VisibleCellParts['bg'] = null;
  for (let i = layers.length - 1; i >= 0; i--) {
    const { id: layer, cells } = layers[i]!;
    const cell = cells[key];
    if (cell == null) continue;
    if (text == null) {
      // The first layer with text also covers badges from layers below it.
      if (badge == null && cell.badge !== '') badge = { value: cell.badge, layer };
      if (cell.text !== '') text = { value: cell, layer };
    }
    if (bg == null && cell.bg != null) bg = { value: cell.bg, layer };
    if (text != null && bg != null) break;
  }
  return text == null && badge == null && bg == null ? null : { text, badge, bg };
};

export const getVisibleCell = (layers: readonly Layer[], x: number, y: number): Cell | null => {
  const parts = getVisibleCellParts(layers, x, y);
  if (parts == null) return null;
  return {
    text: parts.text?.value.text ?? '',
    fg: parts.text?.value.fg ?? null,
    badge: parts.badge?.value ?? '',
    bg: parts.bg?.value ?? null,
  };
};
