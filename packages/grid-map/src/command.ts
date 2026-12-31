import { clamp } from '@boluo/utils/number';
import {
  type Cell,
  type CellKey,
  type GridMap,
  type Layer,
  type LayerId,
  type LayerMetaPatch,
  MAX_LAYERS,
  applyLayerMetaPatch,
  cellEquals,
  cellKey,
  findLayer,
  getCell,
  hasNonDraftLayer,
  isInside,
  layerEquals,
  layerMetaPatchEquals,
  normalizeCell,
  parseCellKey,
  snapshotLayerMeta,
} from './model';

/**
 * Commands record results, not intents, so that a change conflicts with someone else's edit
 * exactly when its `before` no longer matches the map.
 */
export interface CellChange {
  readonly layer: LayerId;
  readonly x: number;
  readonly y: number;
  readonly before: Cell | null;
  readonly after: Cell | null;
}

export type LayerOp =
  | { readonly type: 'add'; readonly layer: Layer; readonly index: number }
  | { readonly type: 'remove'; readonly layer: Layer; readonly index: number }
  | {
      readonly type: 'update';
      readonly id: LayerId;
      readonly before: LayerMetaPatch;
      readonly after: LayerMetaPatch;
    }
  | { readonly type: 'move'; readonly id: LayerId; readonly from: number; readonly to: number }
  | {
      readonly type: 'setDefault';
      readonly before: LayerId | null;
      readonly after: LayerId | null;
    };

export const COMMAND_KINDS = [
  'paint',
  'text',
  'facing',
  'erase',
  'fill',
  'clear',
  'move',
  'copy',
  'addLayer',
  'removeLayer',
  'updateLayer',
  'moveLayer',
  'setDefaultLayer',
] as const;

export type CommandKind = (typeof COMMAND_KINDS)[number];

export interface Command {
  readonly kind: CommandKind;
  readonly changes: readonly CellChange[];
  readonly layerOp?: LayerOp;
}

const cropLayerToMap = (map: GridMap, layer: Layer): Layer => {
  const keys = Object.keys(layer.cells);
  if (
    keys.every((key) => {
      const { x, y } = parseCellKey(key);
      return isInside(map, x, y);
    })
  ) {
    return layer;
  }
  const cells: Record<CellKey, Cell> = {};
  for (const key of keys) {
    const { x, y } = parseCellKey(key);
    if (isInside(map, x, y)) cells[key] = layer.cells[key]!;
  }
  return { ...layer, cells };
};

export const resolveLayerOp = (map: GridMap, op: LayerOp): LayerOp | null => {
  switch (op.type) {
    case 'add':
      return findLayer(map, op.layer.id) == null && map.layers.length < MAX_LAYERS
        ? {
            ...op,
            layer: cropLayerToMap(map, op.layer),
            index: clamp(op.index, 0, map.layers.length),
          }
        : null;
    case 'remove': {
      const index = map.layers.findIndex((layer) => layer.id === op.layer.id);
      if (index < 0 || !hasNonDraftLayer(map.layers.filter((_, i) => i !== index))) return null;
      return { type: 'remove', layer: map.layers[index]!, index };
    }
    case 'update': {
      const layer = findLayer(map, op.id);
      if (layer == null) return null;
      const keepsNonDraft =
        op.after.kind !== 'draft' ||
        hasNonDraftLayer(map.layers.filter((layer) => layer.id !== op.id));
      return keepsNonDraft ? { ...op, before: snapshotLayerMeta(layer, op.after) } : null;
    }
    case 'move': {
      const from = map.layers.findIndex((layer) => layer.id === op.id);
      if (from < 0) return null;
      const to = clamp(op.to, 0, map.layers.length - 1);
      return from === to ? null : { type: 'move', id: op.id, from, to };
    }
    case 'setDefault':
      return op.after === map.defaultLayer
        ? null
        : { type: 'setDefault', before: map.defaultLayer, after: op.after };
  }
};

export const applyLayerOp = (map: GridMap, op: LayerOp): GridMap => {
  const resolved = resolveLayerOp(map, op);
  if (resolved == null) return map;
  if (resolved.type === 'setDefault') return { ...map, defaultLayer: resolved.after };
  const layers = [...map.layers];
  switch (resolved.type) {
    case 'add':
      layers.splice(resolved.index, 0, resolved.layer);
      break;
    case 'remove':
      layers.splice(resolved.index, 1);
      break;
    case 'update': {
      const index = layers.findIndex((layer) => layer.id === resolved.id);
      layers[index] = applyLayerMetaPatch(layers[index]!, resolved.after);
      break;
    }
    case 'move': {
      const [moved] = layers.splice(resolved.from, 1);
      layers.splice(resolved.to, 0, moved!);
      break;
    }
  }
  return { ...map, layers };
};

export const invertLayerOp = (op: LayerOp): LayerOp => {
  switch (op.type) {
    case 'add':
      return { type: 'remove', layer: op.layer, index: op.index };
    case 'remove':
      return { type: 'add', layer: op.layer, index: op.index };
    case 'update':
      return { type: 'update', id: op.id, before: op.after, after: op.before };
    case 'move':
      return { type: 'move', id: op.id, from: op.to, to: op.from };
    case 'setDefault':
      return { type: 'setDefault', before: op.after, after: op.before };
  }
};

export const isInverseLayerOp = (prev: LayerOp, next: LayerOp): boolean => {
  if (prev.type === 'add' && next.type === 'remove') return prev.layer.id === next.layer.id;
  if (prev.type === 'remove' && next.type === 'add') {
    return (
      prev.layer.id === next.layer.id &&
      prev.index === next.index &&
      layerEquals(prev.layer, next.layer)
    );
  }
  if (prev.type === 'move' && next.type === 'move') {
    return prev.id === next.id && prev.from === next.to && prev.to === next.from;
  }
  if (prev.type === 'setDefault' && next.type === 'setDefault') {
    return prev.before === next.after && prev.after === next.before;
  }
  if (prev.type === 'update' && next.type === 'update') {
    return (
      prev.id === next.id &&
      layerMetaPatchEquals(prev.before, next.after) &&
      layerMetaPatchEquals(prev.after, next.before)
    );
  }
  return false;
};

export const applyChanges = (map: GridMap, changes: readonly CellChange[]): GridMap => {
  if (changes.length === 0) return map;
  const touched = new Map<LayerId, Record<CellKey, Cell>>();
  for (const change of changes) {
    let cells = touched.get(change.layer);
    if (cells == null) {
      const existing = findLayer(map, change.layer);
      if (existing == null) continue;
      cells = { ...existing.cells };
      touched.set(change.layer, cells);
    }
    const key = cellKey(change.x, change.y);
    if (change.after == null) {
      delete cells[key];
    } else {
      cells[key] = change.after;
    }
  }
  if (touched.size === 0) return map;
  const layers = map.layers.map((layer): Layer => {
    const cells = touched.get(layer.id);
    return cells == null ? layer : { ...layer, cells };
  });
  return { ...map, layers };
};

export const applyCommand = (map: GridMap, command: Command): GridMap => {
  const afterOp = command.layerOp != null ? applyLayerOp(map, command.layerOp) : map;
  return applyChanges(afterOp, command.changes);
};

export const invertCommand = (command: Command): Command => ({
  kind: command.kind,
  changes: command.changes
    .map((change) => ({ ...change, before: change.after, after: change.before }))
    .reverse(),
  ...(command.layerOp != null && { layerOp: invertLayerOp(command.layerOp) }),
});

export class ChangeSet {
  private readonly entries = new Map<string, CellChange>();

  constructor(private readonly base: GridMap) {}

  get(layer: LayerId, x: number, y: number): Cell | null {
    const entry = this.entries.get(changeKey(layer, x, y));
    if (entry != null) return entry.after;
    return getCell(this.base, layer, x, y);
  }

  set(layer: LayerId, x: number, y: number, after: Cell | null): void {
    const key = changeKey(layer, x, y);
    const existing = this.entries.get(key);
    const before = existing ? existing.before : getCell(this.base, layer, x, y);
    this.entries.set(key, { layer, x, y, before, after: normalizeCell(after, this.base.grid) });
  }

  changes(): CellChange[] {
    return [...this.entries.values()].filter((change) => !cellEquals(change.before, change.after));
  }

  toCommand(kind: CommandKind): Command | null {
    const changes = this.changes();
    return changes.length === 0 ? null : { kind, changes };
  }
}

export const changeKey = (layer: LayerId, x: number, y: number) => `${layer}:${x},${y}`;
