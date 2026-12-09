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

export const MAX_MAP_SIZE = 100;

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
  if (!isValidSize(width) || !isValidSize(height)) {
    throw new RangeError(`Invalid map size: ${width}x${height}`);
  }
  const layers = PRESET_LAYERS.map((preset): Layer => ({
    id: preset,
    name: { kind: 'preset', preset },
    cells: {},
  }));
  return { grid, width, height, layers };
};

const isValidSize = (size: number): boolean =>
  Number.isInteger(size) && size >= 1 && size <= MAX_MAP_SIZE;

export const isInside = (map: GridMap, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < map.width && y < map.height;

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

export const getVisibleCell = (layers: readonly Layer[], x: number, y: number): Cell | null => {
  const key = cellKey(x, y);
  let text = '';
  let badge = '';
  let fg: Color | null = null;
  let bg: Color | null = null;
  for (let i = layers.length - 1; i >= 0; i--) {
    const cell = layers[i]!.cells[key];
    if (cell == null) continue;
    if (text === '') {
      // The first layer with text also covers badges from layers below it.
      if (badge === '') badge = cell.badge;
      text = cell.text;
      if (text !== '') fg = cell.fg;
    }
    bg ??= cell.bg;
    if (text !== '' && bg != null) break;
  }
  return text === '' && badge === '' && bg == null ? null : { text, badge, fg, bg };
};
