import { type CellChange, changeKey } from './command';
import { type LayerId, cellEquals } from './model';

/** The net change to each cell, keyed by `changeKey`. Cells that end as they began are absent. */
export type CellDiff = ReadonlyMap<string, CellChange>;

export const emptyDiff: CellDiff = new Map();

export const addChanges = (diff: CellDiff, changes: Iterable<CellChange>): CellDiff => {
  const result = new Map(diff);
  for (const change of changes) {
    const key = changeKey(change.layer, change.x, change.y);
    const before = result.has(key) ? result.get(key)!.before : change.before;
    if (cellEquals(before, change.after)) {
      result.delete(key);
    } else {
      result.set(key, { ...change, before });
    }
  }
  return result;
};

export const composeDiffs = (first: CellDiff, then: CellDiff): CellDiff =>
  then.size === 0 ? first : addChanges(first, then.values());

export const removeLayerChanges = (diff: CellDiff, layer: LayerId): CellDiff => {
  let result: Map<string, CellChange> | null = null;
  for (const [key, change] of diff) {
    if (change.layer === layer) {
      result ??= new Map(diff);
      result.delete(key);
    }
  }
  return result ?? diff;
};
