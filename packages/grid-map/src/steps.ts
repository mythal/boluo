import {
  type EncodedCell,
  type EncodedGridMap,
  type EncodedLayer,
  type EncodedLogEntry,
  createCellDict,
  decodeGridMap,
  decodeStrictCell,
  decodeStrictLayer,
  decodeStrictLayerDescription,
  decodeStrictLayerIcon,
  decodeStrictLayerId,
  decodeStrictLayerKind,
  decodeStrictLayerName,
  decodeStrictLogEntry,
  encodeGridMap,
  encodeLayerWithDict,
  encodeLogEntry,
  fail,
  isRecord,
} from './codec';
import {
  COMMAND_KINDS,
  type CellChange,
  type Command,
  type CommandKind,
  type LayerOp,
} from './command';
import { MAX_LOG_ENTRIES, type MapLogEntry, mergeLogs } from './log';
import {
  type Cell,
  type CellKey,
  type GridMap,
  type LayerId,
  type LayerMetaPatch,
  type MapDimensions,
  MAX_LAYERS,
  MAX_MAP_SIZE,
  applyLayerMetaPatch,
  cellKey,
  findLayer,
  hasNonDraftLayer,
  isValidMapDimension,
  shiftCells,
} from './model';

export const GRID_MAP_DOCUMENT_FORMAT = 1;
export const GRID_MAP_STATE_MAX_BYTES = 1024 * 1024;
export const GRID_MAP_OFFLINE_REPLACE_BYTES = 512 * 1024;

export interface CellsLayerPatch {
  readonly id: LayerId;
  /** Row-major patch triples `[skip, count, dictIndex, ...]`; index 0 clears cells. */
  readonly patchRuns: readonly number[];
}

export interface CellsStep {
  readonly type: 'cells';
  readonly kind: CommandKind;
  readonly dict: readonly EncodedCell[];
  readonly layers: readonly CellsLayerPatch[];
}

export interface AddLayerStep {
  readonly type: 'addLayer';
  readonly layer: EncodedLayer;
  readonly dict?: readonly EncodedCell[];
  readonly index: number;
}

export interface RemoveLayerStep {
  readonly type: 'removeLayer';
  readonly id: LayerId;
}

export interface UpdateLayerStep {
  readonly type: 'updateLayer';
  readonly id: LayerId;
  readonly patch: LayerMetaPatch;
}

export interface MoveLayerStep {
  readonly type: 'moveLayer';
  readonly id: LayerId;
  readonly to: number;
}

export interface SetDefaultLayerStep {
  readonly type: 'setDefaultLayer';
  readonly id: LayerId | null;
}

export interface ResizeStep {
  readonly type: 'resize';
  readonly width: number;
  readonly height: number;
  readonly dx: number;
  readonly dy: number;
}

export interface LogStep {
  readonly type: 'log';
  readonly entry: EncodedLogEntry;
}

export interface ReplaceStep {
  readonly type: 'replace';
  readonly map: EncodedGridMap;
}

export type MapStep =
  | CellsStep
  | AddLayerStep
  | RemoveLayerStep
  | UpdateLayerStep
  | MoveLayerStep
  | SetDefaultLayerStep
  | ResizeStep
  | LogStep
  | ReplaceStep;

const isInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value);

const isCommandKind = (value: unknown): value is CommandKind =>
  typeof value === 'string' && COMMAND_KINDS.includes(value as CommandKind);

export const encodeLayerOpStep = (op: LayerOp, width: number, height: number): MapStep => {
  switch (op.type) {
    case 'add': {
      const encoded = encodeLayerWithDict(op.layer, width, height);
      return {
        type: 'addLayer',
        layer: encoded.layer,
        ...(encoded.dict.length > 0 && { dict: encoded.dict }),
        index: op.index,
      };
    }
    case 'remove':
      return { type: 'removeLayer', id: op.layer.id };
    case 'update':
      return { type: 'updateLayer', id: op.id, patch: op.after };
    case 'move':
      return { type: 'moveLayer', id: op.id, to: op.to };
    case 'setDefault':
      return { type: 'setDefaultLayer', id: op.after };
  }
};

export const encodeCellsStep = (
  kind: CommandKind,
  changes: readonly CellChange[],
  width: number,
  height: number,
): CellsStep | null => {
  if (changes.length === 0) return null;
  const byLayer = new Map<LayerId, Map<number, Cell | null>>();
  for (const change of changes) {
    if (change.x < 0 || change.y < 0 || change.x >= width || change.y >= height) continue;
    let layerChanges = byLayer.get(change.layer);
    if (layerChanges == null) {
      layerChanges = new Map();
      byLayer.set(change.layer, layerChanges);
    }
    layerChanges.set(change.y * width + change.x, change.after);
  }
  if (byLayer.size === 0) return null;

  const { dict, indexOf } = createCellDict();
  const layers: CellsLayerPatch[] = [];
  for (const [id, layerChanges] of byLayer) {
    const positions = [...layerChanges.keys()].sort((a, b) => a - b);
    const patchRuns: number[] = [];
    let cursor = 0;
    let i = 0;
    while (i < positions.length) {
      const start = positions[i]!;
      const dictIndex = indexOf(layerChanges.get(start) ?? null);
      let count = 1;
      while (
        i + count < positions.length &&
        positions[i + count] === start + count &&
        indexOf(layerChanges.get(positions[i + count]!) ?? null) === dictIndex
      ) {
        count++;
      }
      patchRuns.push(start - cursor, count, dictIndex);
      cursor = start + count;
      i += count;
    }
    if (patchRuns.length > 0) layers.push({ id, patchRuns });
  }
  return layers.length === 0 ? null : { type: 'cells', kind, dict, layers };
};

export const commandToSteps = (command: Command, mapBefore: GridMap): MapStep[] => {
  const steps: MapStep[] = [];
  const { width, height } = mapBefore;
  if (command.layerOp != null) {
    steps.push(encodeLayerOpStep(command.layerOp, width, height));
  }
  const cellsStep = encodeCellsStep(command.kind, command.changes, width, height);
  if (cellsStep != null) steps.push(cellsStep);
  return steps;
};

export const encodeLogStep = (entry: MapLogEntry): LogStep => ({
  type: 'log',
  entry: encodeLogEntry(entry),
});

export const encodeReplaceStep = (map: GridMap): ReplaceStep => ({
  type: 'replace',
  map: encodeGridMap(map),
});

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export const encodeMapSteps = (steps: readonly MapStep[]): Uint8Array =>
  textEncoder.encode(JSON.stringify(steps));

const decodeLayerPatch = (value: unknown): LayerMetaPatch => {
  if (!isRecord(value)) return fail('Invalid layer patch');
  const patch: {
    name?: LayerMetaPatch['name'];
    kind?: LayerMetaPatch['kind'];
    icon?: LayerMetaPatch['icon'];
    description?: LayerMetaPatch['description'];
  } = {};
  let hasField = false;
  if ('name' in value && value.name !== undefined) {
    patch.name = decodeStrictLayerName(value.name);
    hasField = true;
  }
  if ('kind' in value && value.kind !== undefined) {
    patch.kind = decodeStrictLayerKind(value.kind);
    hasField = true;
  }
  if ('icon' in value && value.icon !== undefined) {
    patch.icon = value.icon === null ? null : decodeStrictLayerIcon(value.icon);
    hasField = true;
  }
  if ('description' in value && value.description !== undefined) {
    patch.description = decodeStrictLayerDescription(value.description);
    hasField = true;
  }
  if (!hasField) return fail('Layer patch is empty');
  return patch;
};

const decodeStep = (value: unknown): MapStep => {
  if (!isRecord(value) || typeof value.type !== 'string') {
    return fail('Map step must be an object with a type');
  }
  switch (value.type) {
    case 'cells': {
      if (!isCommandKind(value.kind)) return fail('Invalid cell step kind');
      if (!Array.isArray(value.dict)) return fail('Cell step dict must be an array');
      if (!Array.isArray(value.layers) || value.layers.length === 0) {
        return fail('Cell step layers must be a non-empty array');
      }
      const layers: CellsLayerPatch[] = value.layers.map((raw): CellsLayerPatch => {
        if (!isRecord(raw)) return fail('Cell layer patch must be an object');
        const id = decodeStrictLayerId(raw.id);
        if (!Array.isArray(raw.patchRuns) || raw.patchRuns.length === 0) {
          return fail('patchRuns must be a non-empty array');
        }
        if (raw.patchRuns.length % 3 !== 0) {
          return fail('patchRuns length must be a multiple of 3');
        }
        const patchRuns: number[] = [];
        for (let i = 0; i < raw.patchRuns.length; i += 3) {
          const skip: unknown = raw.patchRuns[i];
          const count: unknown = raw.patchRuns[i + 1];
          const dictIndex: unknown = raw.patchRuns[i + 2];
          if (!isInteger(skip) || skip < 0) return fail('Invalid patchRuns skip');
          if (!isInteger(count) || count < 1) return fail('Invalid patchRuns count');
          if (!isInteger(dictIndex) || dictIndex < 0) return fail('Invalid patchRuns dictIndex');
          patchRuns.push(skip, count, dictIndex);
        }
        return { id, patchRuns };
      });
      return {
        type: 'cells',
        kind: value.kind,
        dict: value.dict as EncodedCell[],
        layers,
      };
    }
    case 'addLayer': {
      if (!isRecord(value.layer)) return fail('addLayer step requires layer');
      if (!isInteger(value.index) || value.index < 0) return fail('Invalid addLayer index');
      if (value.dict !== undefined && !Array.isArray(value.dict)) {
        return fail('addLayer dict must be an array');
      }
      return {
        type: 'addLayer',
        layer: value.layer as EncodedLayer,
        ...(value.dict !== undefined && { dict: value.dict as EncodedCell[] }),
        index: value.index,
      };
    }
    case 'removeLayer':
      return { type: 'removeLayer', id: decodeStrictLayerId(value.id) };
    case 'updateLayer':
      return {
        type: 'updateLayer',
        id: decodeStrictLayerId(value.id),
        patch: decodeLayerPatch(value.patch),
      };
    case 'moveLayer': {
      if (!isInteger(value.to) || value.to < 0) return fail('Invalid moveLayer index');
      return { type: 'moveLayer', id: decodeStrictLayerId(value.id), to: value.to };
    }
    case 'setDefaultLayer':
      return {
        type: 'setDefaultLayer',
        id: value.id === null ? null : decodeStrictLayerId(value.id),
      };
    case 'resize': {
      if (!isValidMapDimension(value.width) || !isValidMapDimension(value.height)) {
        return fail('Invalid resize dimensions');
      }
      if (
        !isInteger(value.dx) ||
        !isInteger(value.dy) ||
        value.dx < -MAX_MAP_SIZE ||
        value.dx > MAX_MAP_SIZE ||
        value.dy < -MAX_MAP_SIZE ||
        value.dy > MAX_MAP_SIZE
      ) {
        return fail('Invalid resize offset');
      }
      return {
        type: 'resize',
        width: value.width,
        height: value.height,
        dx: value.dx,
        dy: value.dy,
      };
    }
    case 'log': {
      const entry = decodeStrictLogEntry(value.entry);
      return { type: 'log', entry: encodeLogEntry(entry) };
    }
    case 'replace':
      if (!isRecord(value.map)) return fail('replace step requires map');
      return { type: 'replace', map: value.map as EncodedGridMap };
    default:
      return fail(`Unknown map step type: ${value.type}`);
  }
};

export const decodeMapSteps = (value: unknown): MapStep[] => {
  if (!Array.isArray(value) || value.length === 0) {
    return fail('Map steps must be a non-empty array');
  }
  return value.map(decodeStep);
};

const parseJsonBytes = (bytes: Uint8Array, what: string): unknown => {
  try {
    return JSON.parse(textDecoder.decode(bytes));
  } catch (error) {
    return fail(`Invalid ${what} JSON${error instanceof Error ? `: ${error.message}` : ''}`);
  }
};

export const decodeMapStepsBytes = (bytes: Uint8Array): MapStep[] =>
  decodeMapSteps(parseJsonBytes(bytes, 'map step'));

export const decodeGridMapBytes = (bytes: Uint8Array): GridMap =>
  decodeGridMap(parseJsonBytes(bytes, 'grid map'));

export const encodeGridMapBytes = (map: GridMap): Uint8Array =>
  textEncoder.encode(JSON.stringify(encodeGridMap(map)));

export const applyLogEntryToMap = (map: GridMap, entry: MapLogEntry): GridMap => {
  const existingIndex = map.log.findIndex((item) => item.id === entry.id);
  if (existingIndex >= 0) {
    const log = [...map.log];
    log[existingIndex] = entry;
    return { ...map, log };
  }
  return { ...map, log: [...map.log, entry].slice(-MAX_LOG_ENTRIES) };
};

export const applyResizeStep = (
  map: GridMap,
  width: number,
  height: number,
  dx: number,
  dy: number,
): GridMap => {
  if (!isValidMapDimension(width) || !isValidMapDimension(height)) {
    return fail('Invalid resize dimensions');
  }
  if (
    !Number.isInteger(dx) ||
    !Number.isInteger(dy) ||
    dx < -MAX_MAP_SIZE ||
    dx > MAX_MAP_SIZE ||
    dy < -MAX_MAP_SIZE ||
    dy > MAX_MAP_SIZE
  ) {
    return fail('Invalid resize offset');
  }
  const size = { width, height };
  const layers = map.layers.map((layer) => ({
    ...layer,
    cells: shiftCells(layer.cells, dx, dy, size),
  }));
  return { ...map, width, height, layers };
};

/** Calls `visit` for each cell which the patch covers, in ascending order. */
export const visitPatchedCells = (
  runs: readonly number[],
  { width, height }: MapDimensions,
  visit: (key: CellKey, dictIndex: number) => void,
): void => {
  if (runs.length === 0 || runs.length % 3 !== 0) return fail('Invalid patchRuns length');
  const total = width * height;
  let cursor = 0;
  for (let i = 0; i < runs.length; i += 3) {
    const skip = runs[i]!;
    const count = runs[i + 1]!;
    const dictIndex = runs[i + 2]!;
    if (!isInteger(skip) || skip < 0 || !isInteger(count) || count < 1) {
      return fail('Invalid patchRuns span');
    }
    if (!isInteger(dictIndex) || dictIndex < 0) return fail('Invalid patchRuns dictIndex');
    cursor += skip;
    if (cursor + count > total) return fail('patchRuns exceed map bounds');
    for (let pos = cursor; pos < cursor + count; pos++) {
      visit(cellKey(pos % width, Math.floor(pos / width)), dictIndex);
    }
    cursor += count;
  }
};

/**
 * Cell records which only the current run of steps refers to, so that further steps may change
 * them in place. Copying a full layer for each step takes milliseconds.
 */
export type OwnedCells = WeakSet<Readonly<Record<CellKey, Cell>>>;

export const ownCells = (
  cells: Readonly<Record<CellKey, Cell>>,
  owned: OwnedCells,
): Record<CellKey, Cell> => {
  if (owned.has(cells)) return cells;
  const copy = { ...cells };
  owned.add(copy);
  return copy;
};

/** Leaves `map` alone, except for the cell records in `owned`. */
export const applyMapStep = (
  map: GridMap,
  step: MapStep,
  owned: OwnedCells = new WeakSet(),
): GridMap => {
  switch (step.type) {
    case 'cells': {
      const dict = step.dict.map((entry) => decodeStrictCell(entry, map.grid));
      const seenLayers = new Set<LayerId>();
      const touched = new Map<LayerId, Record<CellKey, Cell>>();
      for (const layerPatch of step.layers) {
        if (seenLayers.has(layerPatch.id)) {
          return fail(`Duplicate layer id in cell step: ${layerPatch.id}`);
        }
        seenLayers.add(layerPatch.id);
        const existing = findLayer(map, layerPatch.id);
        if (existing == null) return fail(`Unknown layer id: ${layerPatch.id}`);
        const cells = ownCells(existing.cells, owned);
        visitPatchedCells(layerPatch.patchRuns, map, (key, dictIndex) => {
          if (dictIndex > dict.length) return fail('Invalid patchRuns dictIndex');
          if (dictIndex === 0) delete cells[key];
          else cells[key] = dict[dictIndex - 1]!;
        });
        touched.set(layerPatch.id, cells);
      }
      return {
        ...map,
        layers: map.layers.map((layer) => {
          const cells = touched.get(layer.id);
          return cells == null ? layer : { ...layer, cells };
        }),
      };
    }
    case 'addLayer': {
      if (map.layers.length >= MAX_LAYERS) return fail('Too many layers');
      if (!isInteger(step.index) || step.index < 0 || step.index > map.layers.length) {
        return fail('Invalid addLayer index');
      }
      const existingIds = new Set(map.layers.map((layer) => layer.id));
      const layer = decodeStrictLayer(
        step.layer,
        step.dict,
        map.grid,
        map.width,
        map.height,
        existingIds,
      );
      const layers = [...map.layers];
      layers.splice(step.index, 0, layer);
      return { ...map, layers };
    }
    case 'removeLayer': {
      const index = map.layers.findIndex((layer) => layer.id === step.id);
      if (index < 0) return fail(`Unknown layer id: ${step.id}`);
      const layers = map.layers.filter((_, i) => i !== index);
      if (!hasNonDraftLayer(layers)) return fail('Map must have at least one non-draft layer');
      return { ...map, layers };
    }
    case 'updateLayer': {
      const index = map.layers.findIndex((layer) => layer.id === step.id);
      if (index < 0) return fail(`Unknown layer id: ${step.id}`);
      const patch = decodeLayerPatch(step.patch);
      const layers = [...map.layers];
      layers[index] = applyLayerMetaPatch(layers[index]!, patch);
      if (!hasNonDraftLayer(layers)) return fail('Map must have at least one non-draft layer');
      return { ...map, layers };
    }
    case 'moveLayer': {
      const from = map.layers.findIndex((layer) => layer.id === step.id);
      if (from < 0) return fail(`Unknown layer id: ${step.id}`);
      if (!isInteger(step.to) || step.to < 0 || step.to >= map.layers.length) {
        return fail('Invalid moveLayer index');
      }
      if (from === step.to) return map;
      const layers = [...map.layers];
      const [moved] = layers.splice(from, 1);
      layers.splice(step.to, 0, moved!);
      return { ...map, layers };
    }
    case 'setDefaultLayer': {
      // `defaultLayer` may name a removed layer so undoing the removal restores it.
      if (step.id !== null) decodeStrictLayerId(step.id);
      return { ...map, defaultLayer: step.id };
    }
    case 'resize':
      return applyResizeStep(map, step.width, step.height, step.dx, step.dy);
    case 'log':
      return applyLogEntryToMap(map, decodeStrictLogEntry(step.entry));
    case 'replace': {
      const next = decodeGridMap(step.map);
      return { ...next, log: mergeLogs(map.log, next.log) };
    }
  }
};

export const applyMapSteps = (map: GridMap, steps: readonly MapStep[]): GridMap => {
  const owned: OwnedCells = new WeakSet();
  return steps.reduce((current, step) => applyMapStep(current, step, owned), map);
};
