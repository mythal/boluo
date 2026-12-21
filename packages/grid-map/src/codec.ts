import { parseHexColor } from '@boluo/color';
import { GRID_KINDS, type GridKind } from './geometry';
import {
  MAX_LOG_ACTOR_ID_LENGTH,
  MAX_LOG_ACTOR_NAME_LENGTH,
  MAX_LOG_ENTRIES,
  MAX_LOG_ID_LENGTH,
  type MapLogAction,
  type MapLogEntry,
} from './log';
import {
  type Cell,
  type CellKey,
  type CellRange,
  type GridMap,
  LAYER_ICONS,
  LAYER_KINDS,
  type Layer,
  type LayerIcon,
  type LayerKind,
  type LayerName,
  PRESET_LAYERS,
  cellKey,
  hasNonDraftLayer,
  isValidMapDimension,
  normalizeCell,
  normalizeLayerDescription,
  normalizeLayerName,
} from './model';
import { normalizeBadge, normalizeText } from './text';

export const GRID_MAP_SCHEMA_VERSION = 2;

const SUPPORTED_SCHEMA_VERSIONS: readonly number[] = [1, GRID_MAP_SCHEMA_VERSION];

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
  kind?: Exclude<LayerKind, 'normal'>;
  icon?: LayerIcon;
  description?: string;
  /**
   * Row-major runs as `[count, index, count, index, ...]`. Index 0 is an empty cell and
   * index `i` is `dict[i - 1]`. Trailing empty cells are omitted.
   */
  runs: number[];
};

export type EncodedLogEntry = {
  id: string;
  at: number;
  actorId: string;
  actorName: string;
  kind: 'gm-mode' | 'unmask';
  count?: number;
  bounds?: [number, number, number, number];
};

export type EncodedGridMap = {
  schemaVersion: typeof GRID_MAP_SCHEMA_VERSION;
  grid: GridKind;
  width: number;
  height: number;
  dict: EncodedCell[];
  layers: EncodedLayer[];
  defaultLayer?: string;
  log?: EncodedLogEntry[];
};

const encodeLogEntry = (entry: MapLogEntry): EncodedLogEntry => {
  if (entry.action.kind === 'gm-mode') {
    return {
      id: entry.id,
      at: entry.at,
      actorId: entry.actorId,
      actorName: entry.actorName,
      kind: 'gm-mode',
    };
  }
  const { count, bounds } = entry.action;
  return {
    id: entry.id,
    at: entry.at,
    actorId: entry.actorId,
    actorName: entry.actorName,
    kind: 'unmask',
    count,
    bounds: [bounds.x0, bounds.y0, bounds.x1, bounds.y1],
  };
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
    return {
      id: layer.id,
      name: layer.name,
      ...(layer.kind !== 'normal' && { kind: layer.kind }),
      ...(layer.icon != null && { icon: layer.icon }),
      ...(layer.description !== '' && { description: layer.description }),
      runs,
    };
  });
  return {
    schemaVersion: GRID_MAP_SCHEMA_VERSION,
    grid: map.grid,
    width: map.width,
    height: map.height,
    dict,
    layers,
    ...(map.defaultLayer != null && { defaultLayer: map.defaultLayer }),
    ...(map.log.length > 0 && { log: map.log.slice(-MAX_LOG_ENTRIES).map(encodeLogEntry) }),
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

const MAX_LAYER_ID_LENGTH = 64;
const isLayerId = (value: unknown): value is string =>
  typeof value === 'string' && value !== '' && value.length <= MAX_LAYER_ID_LENGTH;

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

const decodeCell = (value: unknown, grid: GridKind): Cell | null => {
  if (!isRecord(value)) return fail('Dictionary entry is not an object');
  return normalizeCell(
    {
      text: normalizeText(decodeString(value.text)),
      badge: normalizeBadge(decodeString(value.badge)),
      fg: decodeColor(value.fg),
      bg: decodeColor(value.bg),
    },
    grid,
  );
};

const decodeLayerName = (value: unknown): LayerName => {
  if (!isRecord(value)) return fail('Layer name is not an object');
  if (value.kind === 'preset') {
    const preset = PRESET_LAYERS.find((name) => name === value.preset);
    return preset == null ? fail('Unknown preset layer') : { kind: 'preset', preset };
  }
  if (value.kind === 'custom' && typeof value.text === 'string') {
    return normalizeLayerName({ kind: 'custom', text: value.text }) ?? fail('Empty layer name');
  }
  return fail('Invalid layer name');
};

const decodeLayerKind = (value: unknown): LayerKind => {
  if (value == null) return 'normal';
  const kind = LAYER_KINDS.find((candidate) => candidate === value);
  return kind == null ? fail('Invalid layer kind') : kind;
};

const decodeLayerIcon = (value: unknown): LayerIcon | null => {
  if (value == null) return null;
  const icon = LAYER_ICONS.find((candidate) => candidate === value);
  return icon == null ? fail('Invalid layer icon') : icon;
};

const decodeLayerDescription = (value: unknown): string => {
  if (value == null) return '';
  if (typeof value !== 'string') return fail('Layer description is not a string');
  return normalizeLayerDescription(value);
};

const decodeBounds = (value: unknown): CellRange => {
  if (!Array.isArray(value) || value.length !== 4) return fail('Invalid log bounds');
  const [x0, y0, x1, y1] = value as unknown[];
  if (
    typeof x0 !== 'number' ||
    typeof y0 !== 'number' ||
    typeof x1 !== 'number' ||
    typeof y1 !== 'number' ||
    !Number.isInteger(x0) ||
    !Number.isInteger(y0) ||
    !Number.isInteger(x1) ||
    !Number.isInteger(y1) ||
    x0 < 0 ||
    y0 < 0 ||
    x1 < x0 ||
    y1 < y0
  ) {
    return fail('Invalid log bounds');
  }
  return { x0, y0, x1, y1 };
};

const decodeLogEntry = (value: unknown): MapLogEntry => {
  if (!isRecord(value)) return fail('Log entry is not an object');
  const { id, at, actorId, actorName, kind } = value;
  if (typeof id !== 'string' || id === '' || id.length > MAX_LOG_ID_LENGTH) {
    return fail('Invalid log id');
  }
  if (typeof at !== 'number' || !Number.isSafeInteger(at) || at < 0) {
    return fail('Invalid log timestamp');
  }
  if (typeof actorId !== 'string' || actorId === '' || actorId.length > MAX_LOG_ACTOR_ID_LENGTH) {
    return fail('Invalid log actor id');
  }
  if (typeof actorName !== 'string' || actorName.trim() === '') {
    return fail('Invalid log actor name');
  }
  let action: MapLogAction;
  if (kind === 'gm-mode') {
    action = { kind: 'gm-mode' };
  } else if (kind === 'unmask') {
    const { count, bounds } = value;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) {
      return fail('Invalid unmask count');
    }
    action = { kind: 'unmask', count, bounds: decodeBounds(bounds) };
  } else {
    return fail('Invalid log kind');
  }
  return {
    id,
    at,
    actorId,
    actorName: actorName.trim().slice(0, MAX_LOG_ACTOR_NAME_LENGTH),
    action,
  };
};

const decodeLog = (value: unknown): readonly MapLogEntry[] => {
  if (value == null) return [];
  if (!Array.isArray(value)) return fail('Log is not an array');
  const seen = new Set<string>();
  const entries: MapLogEntry[] = [];
  for (const raw of value) {
    const entry = decodeLogEntry(raw);
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    entries.push(entry);
  }
  return entries.slice(-MAX_LOG_ENTRIES);
};

const decodeSize = (value: unknown): number =>
  isValidMapDimension(value) ? value : fail('Invalid map size');

const decodeGrid = (value: unknown): GridKind =>
  GRID_KINDS.find((grid) => grid === value) ?? fail('Invalid grid kind');

const isSupportedSchemaVersion = (value: unknown): boolean =>
  typeof value === 'number' && SUPPORTED_SCHEMA_VERSIONS.includes(value);

export const decodeGridMapSize = (value: unknown): { width: number; height: number } | null => {
  if (!isRecord(value) || !isSupportedSchemaVersion(value.schemaVersion)) return null;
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
  if (!isSupportedSchemaVersion(value.schemaVersion)) {
    return fail(`Unsupported schema version: ${String(value.schemaVersion)}`);
  }
  const grid = decodeGrid(value.grid);
  const width = decodeSize(value.width);
  const height = decodeSize(value.height);
  if (!Array.isArray(value.dict)) return fail('Dictionary is not an array');
  const dict = value.dict.map((entry) => decodeCell(entry, grid));
  if (!Array.isArray(value.layers) || value.layers.length === 0) return fail('No layers');
  const ids = new Set<string>();
  let filled = 0;
  const layers = value.layers.map((raw: unknown): Layer => {
    if (!isRecord(raw)) return fail('Layer is not an object');
    const { id } = raw;
    if (!isLayerId(id)) return fail('Invalid layer id');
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
    return {
      id,
      name: decodeLayerName(raw.name),
      kind: decodeLayerKind(raw.kind),
      icon: decodeLayerIcon(raw.icon),
      description: decodeLayerDescription(raw.description),
      cells,
    };
  });
  if (!hasNonDraftLayer(layers)) return fail('Map must have at least one non-draft layer');
  const log = decodeLog(value.log);
  const defaultLayer = isLayerId(value.defaultLayer) ? value.defaultLayer : null;
  return { grid, width, height, layers, defaultLayer, log };
};
