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
  MAX_LAYERS,
  PRESET_LAYERS,
  cellKey,
  hasNonDraftLayer,
  MAX_MAP_SIZE,
  isValidMapDimension,
  normalizeCell,
  normalizeLayerDescription,
  normalizeLayerName,
} from './model';
import { normalizeBadge, normalizeText, sliceSafeUtf16 } from './text';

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

export const encodeLogEntry = (entry: MapLogEntry): EncodedLogEntry => {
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

/** Collects distinct cells. Index 0 is an empty cell and index `i` is `dict[i - 1]`. */
export const createCellDict = () => {
  const dict: EncodedCell[] = [];
  const indexes = new Map<string, number>();
  const indexOf = (cell: Cell | null): number => {
    if (cell == null) return 0;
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
  return { dict, indexOf };
};

const encodeLayer = (
  layer: Layer,
  width: number,
  height: number,
  indexOf: (cell: Cell | null) => number,
): EncodedLayer => {
  const runs: number[] = [];
  let current = 0;
  let count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = indexOf(layer.cells[cellKey(x, y)] ?? null);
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
};

export const encodeGridMap = (map: GridMap): EncodedGridMap => {
  const { dict, indexOf } = createCellDict();
  const layers = map.layers.map((layer) => encodeLayer(layer, map.width, map.height, indexOf));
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

export const encodeCell = (cell: Cell): EncodedCell => ({
  ...(cell.text !== '' && { text: cell.text }),
  ...(cell.badge !== '' && { badge: cell.badge }),
  ...(cell.fg != null && { fg: cell.fg }),
  ...(cell.bg != null && { bg: cell.bg }),
});

export const encodeLayerWithDict = (
  layer: Layer,
  width: number,
  height: number,
): { readonly layer: EncodedLayer; readonly dict: EncodedCell[] } => {
  const { dict, indexOf } = createCellDict();
  return { layer: encodeLayer(layer, width, height, indexOf), dict };
};

export class GridMapDecodeError extends Error {
  override name = 'GridMapDecodeError';
}

export const fail = (message: string): never => {
  throw new GridMapDecodeError(message);
};

/** What lenient decoding fixed, most important first. */
export const GRID_MAP_REPAIRS = [
  'unknown-layer-kind',
  'added-layer',
  'misplaced-cells',
  'cropped',
  'unreadable-cells',
  'colors',
  'layer-settings',
  'grid',
  'log',
] as const;

export type GridMapRepair = (typeof GRID_MAP_REPAIRS)[number];

/** Called wherever the data breaks the format: strict decoding throws, lenient decoding fixes. */
type Repair = (repair: GridMapRepair, message: string) => void;

const refuse: Repair = (_, message) => fail(message);

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value != null && !Array.isArray(value);

const MAX_LAYER_ID_LENGTH = 64;
const isLayerId = (value: unknown): value is string =>
  typeof value === 'string' && value !== '' && value.length <= MAX_LAYER_ID_LENGTH;

/** A guard against crafted maps, not a drawing limit. */
const MAX_FILLED_CELLS = 200_000;

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1;

const isIndex = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** Takes `#rrggbb`, `#rgb` and `#rrggbbaa` (alpha dropped), with or without the `#`. */
const parseColor = (value: string): string | null => {
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim())?.[1];
  if (hex == null) return null;
  const rgb = hex.length === 3 ? Array.from(hex, (digit) => digit + digit).join('') : hex;
  return `#${rgb.slice(0, 6).toLowerCase()}`;
};

const decodeColor = (value: unknown, repair: Repair): string | null => {
  if (value == null) return null;
  const color = typeof value === 'string' ? parseColor(value) : null;
  if (color == null) repair('colors', `Invalid color: ${JSON.stringify(value)}`);
  return color;
};

const decodeString = (value: unknown, repair: Repair): string => {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  repair('unreadable-cells', 'Text is not a string');
  return '';
};

const decodeCell = (value: unknown, grid: GridKind, repair: Repair): Cell | null => {
  if (!isRecord(value)) {
    repair('unreadable-cells', 'Dictionary entry is not an object');
    return null;
  }
  return normalizeCell(
    {
      text: normalizeText(decodeString(value.text, repair)),
      badge: normalizeBadge(decodeString(value.badge, repair)),
      fg: decodeColor(value.fg, repair),
      bg: decodeColor(value.bg, repair),
    },
    grid,
  );
};

const decodeLayerName = (value: unknown, fallback: string, repair: Repair): LayerName => {
  if (isRecord(value)) {
    if (value.kind === 'preset') {
      const preset = PRESET_LAYERS.find((name) => name === value.preset);
      if (preset != null) return { kind: 'preset', preset };
      repair('layer-settings', 'Unknown preset layer');
      const text = typeof value.preset === 'string' ? value.preset : '';
      return normalizeLayerName({ kind: 'custom', text }) ?? { kind: 'custom', text: fallback };
    }
    if (value.kind === 'custom' && typeof value.text === 'string') {
      const name = normalizeLayerName({ kind: 'custom', text: value.text });
      if (name != null) return name;
    }
  }
  repair('layer-settings', 'Invalid layer name');
  return { kind: 'custom', text: fallback };
};

const decodeLayerKind = (value: unknown, repair: Repair): LayerKind => {
  if (value == null) return 'normal';
  const kind = LAYER_KINDS.find((candidate) => candidate === value);
  if (kind != null) return kind;
  // A misspelt mask must not show its cells to players.
  repair('unknown-layer-kind', 'Invalid layer kind');
  return 'draft';
};

const decodeLayerIcon = (value: unknown, repair: Repair): LayerIcon | null => {
  if (value == null) return null;
  const icon = LAYER_ICONS.find((candidate) => candidate === value);
  if (icon == null) repair('layer-settings', 'Invalid layer icon');
  return icon ?? null;
};

const decodeLayerDescription = (value: unknown, repair: Repair): string => {
  if (value == null) return '';
  if (typeof value === 'string') return normalizeLayerDescription(value);
  repair('layer-settings', 'Layer description is not a string');
  return '';
};

/** Gives a missing, invalid or repeated id the first free `base`, `base-2`, `base-3`, …. */
const takeLayerId = (
  value: unknown,
  fallback: string,
  ids: Set<string>,
  repair: Repair,
): string => {
  if (isLayerId(value) && !ids.has(value)) {
    ids.add(value);
    return value;
  }
  repair('layer-settings', isLayerId(value) ? `Duplicate layer id: ${value}` : 'Invalid layer id');
  const base = isLayerId(value)
    ? sliceSafeUtf16(value, MAX_LAYER_ID_LENGTH - 4) || fallback
    : fallback;
  let id = base;
  for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
  ids.add(id);
  return id;
};

interface Extent {
  /** The width the runs were written for, which may exceed the map. */
  readonly stride: number;
  readonly total: number;
  readonly width: number;
  readonly height: number;
}

const decodeRuns = (
  value: unknown,
  dict: readonly (Cell | null)[],
  extent: Extent,
  filled: { count: number },
  repair: Repair,
): Record<CellKey, Cell> => {
  const cells: Record<CellKey, Cell> = {};
  if (!Array.isArray(value)) {
    repair('misplaced-cells', 'Runs are not an array');
    return cells;
  }
  if (value.length % 2 !== 0) repair('misplaced-cells', 'Run without a dictionary index');
  let position = 0;
  for (let i = 0; i + 1 < value.length; i += 2) {
    const count: unknown = value[i];
    const index: unknown = value[i + 1];
    if (!isCount(count)) {
      repair('misplaced-cells', 'Invalid run length');
      continue;
    }
    let cell: Cell | null = null;
    if (isIndex(index) && index <= dict.length) {
      cell = index === 0 ? null : dict[index - 1]!;
    } else {
      repair('unreadable-cells', 'Invalid dictionary index');
    }
    if (position + count > extent.total) repair('cropped', 'Runs exceed the map');
    const end = Math.min(position + count, extent.total);
    if (cell != null) {
      // Row by row, so that a run over a cropped area costs nothing for the cells it loses.
      for (let start = position; start < end;) {
        const y = Math.floor(start / extent.stride);
        const rowEnd = Math.min(end, (y + 1) * extent.stride);
        if (y >= extent.height) break;
        const x0 = start - y * extent.stride;
        const x1 = Math.min(rowEnd - y * extent.stride, extent.width);
        for (let x = x0; x < x1; x++) {
          if (++filled.count > MAX_FILLED_CELLS) return fail('Too many filled cells');
          cells[cellKey(x, y)] = cell;
        }
        start = rowEnd;
      }
    }
    position = end;
  }
  return cells;
};

/** Cells listed one by one as `{ x, y, text, … }`, which is easier to write by hand than runs. */
const decodeCellList = (
  value: unknown,
  grid: GridKind,
  extent: Extent,
  filled: { count: number },
  repair: Repair,
): Record<CellKey, Cell> => {
  const cells: Record<CellKey, Cell> = {};
  if (!Array.isArray(value)) {
    repair('unreadable-cells', 'Cells are not an array');
    return cells;
  }
  for (const entry of value) {
    const cell = decodeCell(entry, grid, repair);
    if (cell == null) continue;
    const { x, y } = entry as Record<string, unknown>;
    if (!isIndex(x) || !isIndex(y)) {
      repair('unreadable-cells', 'Invalid cell position');
      continue;
    }
    if (x >= extent.width || y >= extent.height) {
      repair('cropped', 'Cell outside the map');
      continue;
    }
    if (++filled.count > MAX_FILLED_CELLS) return fail('Too many filled cells');
    cells[cellKey(x, y)] = cell;
  }
  return cells;
};

/** A layer holds runs, a cell list, or both, the list written over the runs. */
const decodeLayerCells = (
  raw: Record<string, unknown>,
  dict: readonly (Cell | null)[],
  grid: GridKind,
  extent: Extent,
  filled: { count: number },
  repair: Repair,
): Record<CellKey, Cell> => {
  const runs = raw.runs == null ? {} : decodeRuns(raw.runs, dict, extent, filled, repair);
  if (raw.cells == null) return runs;
  return { ...runs, ...decodeCellList(raw.cells, grid, extent, filled, repair) };
};

const decodeBounds = (value: unknown): CellRange | null => {
  if (!Array.isArray(value) || value.length !== 4) return null;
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
    return null;
  }
  return { x0, y0, x1, y1 };
};

/** Returns the reason the entry is invalid instead of the entry. */
const decodeLogEntry = (value: unknown): MapLogEntry | string => {
  if (!isRecord(value)) return 'Log entry is not an object';
  const { id, at, actorId, actorName, kind } = value;
  if (typeof id !== 'string' || id === '' || id.length > MAX_LOG_ID_LENGTH) {
    return 'Invalid log id';
  }
  if (typeof at !== 'number' || !Number.isSafeInteger(at) || at < 0) {
    return 'Invalid log timestamp';
  }
  if (typeof actorId !== 'string' || actorId === '' || actorId.length > MAX_LOG_ACTOR_ID_LENGTH) {
    return 'Invalid log actor id';
  }
  if (typeof actorName !== 'string' || actorName.trim() === '') {
    return 'Invalid log actor name';
  }
  let action: MapLogAction;
  if (kind === 'gm-mode') {
    action = { kind: 'gm-mode' };
  } else if (kind === 'unmask') {
    const { count } = value;
    if (!isCount(count)) return 'Invalid unmask count';
    const bounds = decodeBounds(value.bounds);
    if (bounds == null) return 'Invalid log bounds';
    action = { kind: 'unmask', count, bounds };
  } else {
    return 'Invalid log kind';
  }
  return {
    id,
    at,
    actorId,
    actorName: sliceSafeUtf16(actorName.trim(), MAX_LOG_ACTOR_NAME_LENGTH).trim(),
    action,
  };
};

const decodeLog = (value: unknown, repair: Repair): readonly MapLogEntry[] => {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    repair('log', 'Log is not an array');
    return [];
  }
  const seen = new Set<string>();
  const entries: MapLogEntry[] = [];
  for (const raw of value) {
    const entry = decodeLogEntry(raw);
    if (typeof entry === 'string') {
      repair('log', entry);
      continue;
    }
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    entries.push(entry);
  }
  return entries.slice(-MAX_LOG_ENTRIES);
};

const decodeSize = (value: unknown): number =>
  isValidMapDimension(value) ? value : fail('Invalid map size');

/** Beyond this a file is not a map that was cropped but a mistake. */
const MAX_CROPPED_SIZE = 1000;

/** The size the runs were written for, and the part of it that fits on a map. */
const decodeSpan = (value: unknown, repair: Repair): { written: number; kept: number } => {
  if (isValidMapDimension(value)) return { written: value, kept: value };
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_CROPPED_SIZE
  ) {
    return fail('Invalid map size');
  }
  repair('cropped', 'Map too large');
  return { written: value, kept: MAX_MAP_SIZE };
};

const decodeGrid = (value: unknown, repair: Repair): GridKind => {
  if (value == null) {
    repair('grid', 'Missing grid kind');
    return 'square';
  }
  return GRID_KINDS.find((grid) => grid === value) ?? fail('Invalid grid kind');
};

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

const decodeLayer = (
  raw: Record<string, unknown>,
  fallback: { readonly id: string; readonly name: string },
  ids: Set<string>,
  dict: readonly (Cell | null)[],
  grid: GridKind,
  extent: Extent,
  filled: { count: number },
  repair: Repair,
): Layer => ({
  id: takeLayerId(raw.id, fallback.id, ids, repair),
  name: decodeLayerName(raw.name, fallback.name, repair),
  kind: decodeLayerKind(raw.kind, repair),
  icon: decodeLayerIcon(raw.icon, repair),
  description: decodeLayerDescription(raw.description, repair),
  cells: decodeLayerCells(raw, dict, grid, extent, filled, repair),
});

const decodeLayers = (
  value: unknown,
  dict: readonly (Cell | null)[],
  grid: GridKind,
  extent: Extent,
  repair: Repair,
): Layer[] => {
  if (!Array.isArray(value) || value.length === 0) {
    repair('added-layer', 'No layers');
    return [];
  }
  const ids = new Set<string>();
  const filled = { count: 0 };
  const layers: Layer[] = [];
  value.forEach((raw: unknown, i) => {
    if (repair !== refuse && layers.length >= MAX_LAYERS) {
      repair('layer-settings', 'Too many layers');
      return;
    }
    if (!isRecord(raw)) {
      repair('layer-settings', 'Layer is not an object');
      return;
    }
    const fallback = { id: `layer-${i + 1}`, name: `Layer ${i + 1}` };
    layers.push(decodeLayer(raw, fallback, ids, dict, grid, extent, filled, repair));
  });
  return layers;
};

/** Players see at least one layer, so a map of drafts gets an empty terrain layer underneath. */
const withVisibleLayer = (layers: Layer[], repair: Repair): Layer[] => {
  if (hasNonDraftLayer(layers)) return layers;
  repair('added-layer', 'Map must have at least one non-draft layer');
  const ids = new Set(layers.map((layer) => layer.id));
  const terrain: Layer = {
    id: takeLayerId('terrain', 'terrain', ids, () => {}),
    name: { kind: 'preset', preset: 'terrain' },
    kind: 'normal',
    icon: null,
    description: '',
    cells: {},
  };
  const kept =
    repair !== refuse && layers.length >= MAX_LAYERS ? layers.slice(0, MAX_LAYERS - 1) : layers;
  return [terrain, ...kept];
};

const decode = (value: unknown, repair: Repair): GridMap => {
  if (!isRecord(value)) return fail('Map is not an object');
  if (!isSupportedSchemaVersion(value.schemaVersion)) {
    return fail(`Unsupported schema version: ${String(value.schemaVersion)}`);
  }
  const grid = decodeGrid(value.grid, repair);
  const columns = decodeSpan(value.width, repair);
  const rows = decodeSpan(value.height, repair);
  const extent: Extent = {
    stride: columns.written,
    total: columns.written * rows.written,
    width: columns.kept,
    height: rows.kept,
  };
  let dict: (Cell | null)[] = [];
  if (Array.isArray(value.dict)) dict = value.dict.map((entry) => decodeCell(entry, grid, repair));
  else if (value.dict != null) repair('unreadable-cells', 'Dictionary is not an array');
  const layers = withVisibleLayer(decodeLayers(value.layers, dict, grid, extent, repair), repair);
  const log = decodeLog(value.log, repair);
  const defaultLayer = isLayerId(value.defaultLayer) ? value.defaultLayer : null;
  return { grid, width: extent.width, height: extent.height, layers, defaultLayer, log };
};

/** Throws `GridMapDecodeError`. */
export const decodeGridMap = (value: unknown): GridMap => decode(value, refuse);

/**
 * Decodes what it can of a map from outside Boluo, such as a hand-written file, and lists what it
 * had to fix. Throws `GridMapDecodeError` only when no map can be made of it.
 */
export const decodeGridMapLeniently = (
  value: unknown,
): { map: GridMap; repairs: readonly GridMapRepair[] } => {
  const found = new Set<GridMapRepair>();
  const map = decode(value, (repair) => {
    found.add(repair);
  });
  return { map, repairs: GRID_MAP_REPAIRS.filter((repair) => found.has(repair)) };
};

export const decodeStrictCell = (value: unknown, grid: GridKind): Cell => {
  const cell = decodeCell(value, grid, refuse);
  if (cell == null) return fail('Dictionary entry is empty');
  return cell;
};

export const decodeStrictLayerId = (value: unknown): string => {
  if (!isLayerId(value)) return fail('Invalid layer id');
  return value;
};

export const decodeStrictLayerName = (value: unknown): LayerName =>
  decodeLayerName(value, '', refuse);

export const decodeStrictLayerKind = (value: unknown): LayerKind => decodeLayerKind(value, refuse);

export const decodeStrictLayerIcon = (value: unknown): LayerIcon | null =>
  decodeLayerIcon(value, refuse);

export const decodeStrictLayerDescription = (value: unknown): string =>
  decodeLayerDescription(value, refuse);

export const decodeStrictLogEntry = (value: unknown): MapLogEntry => {
  const entry = decodeLogEntry(value);
  if (typeof entry === 'string') return fail(entry);
  return entry;
};

export const decodeStrictLayer = (
  value: unknown,
  dictValue: unknown,
  grid: GridKind,
  width: number,
  height: number,
  existingIds: ReadonlySet<string>,
): Layer => {
  if (!isRecord(value)) return fail('Layer is not an object');
  let dict: (Cell | null)[] = [];
  if (dictValue != null) {
    if (!Array.isArray(dictValue)) return fail('Dictionary is not an array');
    dict = dictValue.map((entry) => decodeStrictCell(entry, grid));
  }
  const extent: Extent = { stride: width, total: width * height, width, height };
  return decodeLayer(
    value,
    { id: 'layer', name: '' },
    new Set(existingIds),
    dict,
    grid,
    extent,
    { count: 0 },
    refuse,
  );
};
