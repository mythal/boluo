import { fail } from './codec';
import { type MapLogEntry } from './log';
import {
  type Cell,
  type CellKey,
  type GridMap,
  type Layer,
  type LayerId,
  applyLayerMetaPatch,
  findLayer,
  snapshotLayerMeta,
  withoutHiddenContent,
} from './model';
import { type MapStep, type OwnedCells, applyMapStep, ownCells, visitPatchedCells } from './steps';

export interface ReplayUpdate {
  readonly seq: number;
  readonly authorId: string | null;
  readonly created?: string;
  readonly steps: readonly MapStep[];
}

type InverseOp =
  | {
      readonly type: 'cells';
      readonly patches: readonly {
        readonly layerId: LayerId;
        readonly entries: readonly { readonly key: CellKey; readonly before: Cell | null }[];
      }[];
    }
  | { readonly type: 'addLayer'; readonly id: LayerId }
  | { readonly type: 'removeLayer'; readonly layer: Layer; readonly index: number }
  | {
      readonly type: 'updateLayer';
      readonly id: LayerId;
      readonly before: ReturnType<typeof snapshotLayerMeta>;
    }
  | { readonly type: 'moveLayer'; readonly id: LayerId; readonly from: number; readonly to: number }
  | { readonly type: 'setDefaultLayer'; readonly before: LayerId | null }
  | { readonly type: 'replace'; readonly map: GridMap }
  | { readonly type: 'log'; readonly log: readonly MapLogEntry[] };

interface InverseFrame {
  readonly ops: readonly InverseOp[];
}

const layerIndex = (map: GridMap, id: LayerId): number => {
  const index = map.layers.findIndex((layer) => layer.id === id);
  return index < 0 ? fail(`Unknown layer id: ${id}`) : index;
};

/** What takes the map after `step` back to `before`. Read it before applying the step. */
const inverseOf = (before: GridMap, step: MapStep): InverseOp => {
  switch (step.type) {
    case 'cells':
      return {
        type: 'cells',
        patches: step.layers.map(({ id, patchRuns }) => {
          const { cells } = before.layers[layerIndex(before, id)]!;
          const entries: { readonly key: CellKey; readonly before: Cell | null }[] = [];
          visitPatchedCells(patchRuns, before, (key) => {
            entries.push({ key, before: cells[key] ?? null });
          });
          return { layerId: id, entries };
        }),
      };
    case 'addLayer':
      return { type: 'addLayer', id: step.layer.id };
    case 'removeLayer': {
      const index = layerIndex(before, step.id);
      return { type: 'removeLayer', layer: before.layers[index]!, index };
    }
    case 'updateLayer': {
      const layer = before.layers[layerIndex(before, step.id)]!;
      return { type: 'updateLayer', id: step.id, before: snapshotLayerMeta(layer, step.patch) };
    }
    case 'moveLayer':
      return { type: 'moveLayer', id: step.id, from: layerIndex(before, step.id), to: step.to };
    case 'setDefaultLayer':
      return { type: 'setDefaultLayer', before: before.defaultLayer };
    case 'log':
      return { type: 'log', log: before.log };
    case 'resize':
    case 'replace':
      return { type: 'replace', map: before };
  }
};

const applyInverseOp = (map: GridMap, inverse: InverseOp, owned: OwnedCells): GridMap => {
  switch (inverse.type) {
    case 'cells': {
      const touched = new Map<LayerId, Record<CellKey, Cell>>();
      for (const patch of inverse.patches) {
        const existing = findLayer(map, patch.layerId);
        if (existing == null) throw new Error(`Unknown layer id during rewind: ${patch.layerId}`);
        const cells = ownCells(existing.cells, owned);
        for (const entry of patch.entries) {
          if (entry.before == null) delete cells[entry.key];
          else cells[entry.key] = entry.before;
        }
        touched.set(patch.layerId, cells);
      }
      return {
        ...map,
        layers: map.layers.map((layer) => {
          const cells = touched.get(layer.id);
          return cells == null ? layer : { ...layer, cells };
        }),
      };
    }
    case 'addLayer':
      return { ...map, layers: map.layers.filter((layer) => layer.id !== inverse.id) };
    case 'removeLayer': {
      const layers = [...map.layers];
      layers.splice(inverse.index, 0, inverse.layer);
      return { ...map, layers };
    }
    case 'updateLayer': {
      const index = map.layers.findIndex((layer) => layer.id === inverse.id);
      if (index < 0) throw new Error(`Unknown layer id during rewind: ${inverse.id}`);
      const layers = [...map.layers];
      layers[index] = applyLayerMetaPatch(layers[index]!, inverse.before);
      return { ...map, layers };
    }
    case 'moveLayer': {
      const layers = [...map.layers];
      const [moved] = layers.splice(inverse.to, 1);
      layers.splice(inverse.from, 0, moved!);
      return { ...map, layers };
    }
    case 'setDefaultLayer':
      return { ...map, defaultLayer: inverse.before };
    case 'log':
      return { ...map, log: inverse.log };
    case 'replace':
      return inverse.map;
  }
};

export class GridMapReplay {
  private readonly updates: ReplayUpdate[] = [];
  private readonly frames: InverseFrame[] = [];
  private map: GridMap;
  private cursor = 0;

  constructor(
    baseMap: GridMap,
    readonly minSeq: number,
  ) {
    this.map = baseMap;
  }

  get currentSeq(): number {
    return this.minSeq + this.cursor;
  }

  get maxSeq(): number {
    return this.minSeq + this.updates.length;
  }

  appendUpdates(updates: readonly ReplayUpdate[]): void {
    for (const update of updates) {
      const expected = this.minSeq + this.updates.length + 1;
      if (update.seq !== expected) {
        throw new Error(`Expected replay update seq ${expected}, got ${update.seq}`);
      }
      this.updates.push(update);
    }
  }

  getMap(options: { readonly gmMode?: boolean } = {}): GridMap {
    const gmMode = options.gmMode ?? true;
    return gmMode ? this.map : withoutHiddenContent(this.map);
  }

  stepForward(owned: OwnedCells = new WeakSet()): boolean {
    const update = this.updates[this.cursor];
    if (update == null) return false;
    let next = this.map;
    const ops: InverseOp[] = [];
    for (const step of update.steps) {
      ops.push(inverseOf(next, step));
      next = applyMapStep(next, step, owned);
    }
    this.map = next;
    this.frames[this.cursor] = { ops };
    this.cursor += 1;
    return true;
  }

  stepBackward(owned: OwnedCells = new WeakSet()): boolean {
    if (this.cursor === 0) return false;
    const frame = this.frames[this.cursor - 1];
    if (frame == null) throw new Error('Missing inverse frame during replay rewind');
    let next = this.map;
    for (let i = frame.ops.length - 1; i >= 0; i--) {
      next = applyInverseOp(next, frame.ops[i]!, owned);
    }
    this.map = next;
    this.cursor -= 1;
    return true;
  }

  seekTo(targetSeq: number): void {
    const clamped = Math.max(this.minSeq, Math.min(this.maxSeq, targetSeq));
    const owned: OwnedCells = new WeakSet();
    while (this.currentSeq < clamped) this.stepForward(owned);
    while (this.currentSeq > clamped) this.stepBackward(owned);
  }
}
