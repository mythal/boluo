import { parseHexColor } from '@boluo/color';
import { GRID_KINDS, type GridKind } from './geometry';
import {
  type Cell,
  type CellKey,
  type GridMap,
  type Layer,
  type LayerName,
  PRESET_LAYERS,
  cellKey,
  isValidMapDimension,
  normalizeCell,
} from './model';
import { normalizeBadge, normalizeText } from './text';

export const GRID_MAP_SCHEMA_VERSION = 1;

// Plain JSON types, so that encoded maps type-check as JSON values.

export type EncodedCell = {
  text?: string;
  badge?: string;
  fg?: string;
  bg?: string;
};

export type EncodedLayer = {
  id: string;
  name: LayerName;
  /**
   * Row-major runs as `[count, index, count, index, ...]`. Index 0 is an empty cell and
   * index `i` is `dict[i - 1]`. Trailing empty cells are omitted.
   */
  runs: number[];
};

export type EncodedGridMap = {
  schemaVersion: typeof GRID_MAP_SCHEMA_VERSION;
  grid: GridKind;
  width: number;
  height: number;
  dict: EncodedCell[];
  layers: EncodedLayer[];
};

export const encodeGridMap = (map: GridMap): EncodedGridMap => {
  const dict: EncodedCell[] = [];
  const indexes = new Map<string, number>();
  const indexOf = (cell: Cell): number => {
    const encoded = encodeCell(cell);
    const key = JSON.stringify(encoded);
    let index = indexes.get(key);
    if (index == null) {
      dict.push(encoded);
      index = dict.length;
      indexes.set(key, index);
    }
    return index;
  };
  const layers = map.layers.map((layer): EncodedLayer => {
    const runs: number[] = [];
    let current = 0;
    let count = 0;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const cell = layer.cells[cellKey(x, y)];
        const index = cell == null ? 0 : indexOf(cell);
        if (index === current) {
          count++;
          continue;
        }
        if (count > 0) runs.push(count, current);
        current = index;
        count = 1;
      }
    }
    if (current !== 0) runs.push(count, current);
    return { id: layer.id, name: layer.name, runs };
  });
  return {
    schemaVersion: GRID_MAP_SCHEMA_VERSION,
    grid: map.grid,
    width: map.width,
    height: map.height,
    dict,
    layers,
  };
};

const encodeCell = (cell: Cell): EncodedCell => ({
  ...(cell.text !== '' && { text: cell.text }),
  ...(cell.badge !== '' && { badge: cell.badge }),
  ...(cell.fg != null && { fg: cell.fg }),
  ...(cell.bg != null && { bg: cell.bg }),
});

export class GridMapDecodeError extends Error {
  override name = 'GridMapDecodeError';
}

const fail = (message: string): never => {
  throw new GridMapDecodeError(message);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value != null && !Array.isArray(value);

const MAX_CUSTOM_LAYER_NAME_LENGTH = 32;
const MAX_LAYER_ID_LENGTH = 64;
/** A guard against crafted maps, not a drawing limit. */
const MAX_FILLED_CELLS = 200_000;

const decodeColor = (value: unknown): string | null => {
  if (value == null) return null;
  if (typeof value !== 'string') return fail('Color is not a string');
  return parseHexColor(value)?.toLowerCase() ?? fail(`Invalid color: ${value}`);
};

const decodeString = (value: unknown): string => {
  if (value == null) return '';
  return typeof value === 'string' ? value : fail('Text is not a string');
};

const decodeCell = (value: unknown): Cell | null => {
  if (!isRecord(value)) return fail('Dictionary entry is not an object');
  return normalizeCell({
    text: normalizeText(decodeString(value.text)),
    badge: normalizeBadge(decodeString(value.badge)),
    fg: decodeColor(value.fg),
    bg: decodeColor(value.bg),
  });
};

const decodeLayerName = (value: unknown): LayerName => {
  if (!isRecord(value)) return fail('Layer name is not an object');
  if (value.kind === 'preset') {
    const preset = PRESET_LAYERS.find((name) => name === value.preset);
    return preset == null ? fail('Unknown preset layer') : { kind: 'preset', preset };
  }
  if (value.kind === 'custom' && typeof value.text === 'string') {
    const text = value.text.trim().slice(0, MAX_CUSTOM_LAYER_NAME_LENGTH);
    return text === '' ? fail('Empty layer name') : { kind: 'custom', text };
  }
  return fail('Invalid layer name');
};

const decodeSize = (value: unknown): number =>
  isValidMapDimension(value) ? value : fail('Invalid map size');

const decodeGrid = (value: unknown): GridKind =>
  GRID_KINDS.find((grid) => grid === value) ?? fail('Invalid grid kind');

export const decodeGridMapSize = (value: unknown): { width: number; height: number } | null => {
  if (!isRecord(value) || value.schemaVersion !== GRID_MAP_SCHEMA_VERSION) return null;
  try {
    return { width: decodeSize(value.width), height: decodeSize(value.height) };
  } catch (error) {
    if (error instanceof GridMapDecodeError) return null;
    throw error;
  }
};

/** Throws `GridMapDecodeError`. */
export const decodeGridMap = (value: unknown): GridMap => {
  if (!isRecord(value)) return fail('Map is not an object');
  if (value.schemaVersion !== GRID_MAP_SCHEMA_VERSION) {
    return fail(`Unsupported schema version: ${String(value.schemaVersion)}`);
  }
  const grid = decodeGrid(value.grid);
  const width = decodeSize(value.width);
  const height = decodeSize(value.height);
  if (!Array.isArray(value.dict)) return fail('Dictionary is not an array');
  const dict = value.dict.map(decodeCell);
  if (!Array.isArray(value.layers) || value.layers.length === 0) return fail('No layers');
  const ids = new Set<string>();
  let filled = 0;
  const layers = value.layers.map((raw: unknown): Layer => {
    if (!isRecord(raw)) return fail('Layer is not an object');
    const { id } = raw;
    if (typeof id !== 'string' || id === '' || id.length > MAX_LAYER_ID_LENGTH) {
      return fail('Invalid layer id');
    }
    if (ids.has(id)) return fail(`Duplicate layer id: ${id}`);
    ids.add(id);
    if (!Array.isArray(raw.runs) || raw.runs.length % 2 !== 0) return fail('Invalid runs');
    const cells: Record<CellKey, Cell> = {};
    const total = width * height;
    let position = 0;
    for (let i = 0; i < raw.runs.length; i += 2) {
      const count: unknown = raw.runs[i];
      const index: unknown = raw.runs[i + 1];
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) {
        return fail('Invalid run length');
      }
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
        return fail('Invalid dictionary index');
      }
      if (index > dict.length) return fail('Dictionary index out of range');
      if (position + count > total) return fail('Runs exceed the map');
      const cell = index === 0 ? null : dict[index - 1]!;
      if (cell != null) {
        filled += count;
        if (filled > MAX_FILLED_CELLS) return fail('Too many filled cells');
        for (let p = position; p < position + count; p++) {
          cells[cellKey(p % width, Math.floor(p / width))] = cell;
        }
      }
      position += count;
    }
    return { id, name: decodeLayerName(raw.name), cells };
  });
  return { grid, width, height, layers };
};
