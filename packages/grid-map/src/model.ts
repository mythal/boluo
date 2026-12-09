/**
 * In-memory model of a grid map.
 *
 * This is the structure the editor works on. It is plain, JSON-serializable data,
 * but it is not the storage format: the persisted payload is a separate encoding
 * of this model.
 */

import { type GridKind } from './geometry';

/** Preset layers, from bottom to top. Upper layers cover lower ones. */
export const LAYERS = ['terrain', 'object', 'effect', 'creature', 'overlay'] as const;

export type LayerId = (typeof LAYERS)[number];

/** A color in `#rrggbb` form. */
export type Color = string;

export interface Cell {
  /** Short text, usually one emoji, symbol, or number. Empty when the cell only has colors. */
  readonly text: string;
  /** Text color. `null` means the default text color. Has no effect on emoji. */
  readonly fg: Color | null;
  /** Background color. `null` means transparent. */
  readonly bg: Color | null;
}

/** `"x,y"` */
export type CellKey = string;

/** Sparse layer content: only non-empty cells are stored. */
export type Layer = Readonly<Record<CellKey, Cell>>;

export interface GridMap {
  readonly grid: GridKind;
  /** Columns. */
  readonly width: number;
  /** Rows. */
  readonly height: number;
  readonly layers: Readonly<Record<LayerId, Layer>>;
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
  const layers = Object.fromEntries(LAYERS.map((layer) => [layer, {}])) as Record<LayerId, Layer>;
  return { grid, width, height, layers };
};

const isValidSize = (size: number): boolean =>
  Number.isInteger(size) && size >= 1 && size <= MAX_MAP_SIZE;

export const isInside = (map: GridMap, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < map.width && y < map.height;

/** An empty cell is stored as nothing, so that layers stay sparse. */
export const normalizeCell = (cell: Cell | null): Cell | null =>
  cell == null || (cell.text === '' && cell.fg == null && cell.bg == null) ? null : cell;

/** Compares normalized cells. */
export const cellEquals = (a: Cell | null, b: Cell | null): boolean =>
  a == null || b == null ? a === b : a.text === b.text && a.fg === b.fg && a.bg === b.bg;

export const getCell = (map: GridMap, layer: LayerId, x: number, y: number): Cell | null =>
  map.layers[layer][cellKey(x, y)] ?? null;

/**
 * Compose the layers of a cell: the topmost background and the topmost text win
 * independently, so text on an upper layer can sit on a background from a lower one.
 */
export const getVisibleCell = (map: GridMap, x: number, y: number): Cell | null => {
  const key = cellKey(x, y);
  let text = '';
  let fg: Color | null = null;
  let bg: Color | null = null;
  let hasText = false;
  let hasBg = false;
  for (let i = LAYERS.length - 1; i >= 0; i--) {
    const cell = map.layers[LAYERS[i]!][key];
    if (cell == null) continue;
    if (!hasText && cell.text !== '') {
      text = cell.text;
      fg = cell.fg;
      hasText = true;
    }
    if (!hasBg && cell.bg != null) {
      bg = cell.bg;
      hasBg = true;
    }
    if (hasText && hasBg) break;
  }
  if (!hasText && !hasBg) return null;
  return { text, fg, bg };
};
