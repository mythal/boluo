import { type CellChange, changeKey } from './command';
import { type LayerId, cellEquals } from './model';

/** The net change to each cell, keyed by `changeKey`. Cells that end as they began are absent. */
export type CellDiff = ReadonlyMap<string, CellChange>;

export const emptyDiff: CellDiff = new Map();

export const addChangesInPlace = (
  diff: Map<string, CellChange>,
  changes: Iterable<CellChange>,
): void => {
  for (const change of changes) {
    const key = changeKey(change.layer, change.x, change.y);
    const before = diff.has(key) ? diff.get(key)!.before : change.before;
    if (cellEquals(before, change.after)) {
      diff.delete(key);
    } else {
      diff.set(key, { ...change, before });
    }
  }
};

export const addChanges = (diff: CellDiff, changes: Iterable<CellChange>): CellDiff => {
  const result = new Map(diff);
  addChangesInPlace(result, changes);
  return result;
};

export const composeDiffs = (first: CellDiff, then: CellDiff): CellDiff =>
  then.size === 0 ? first : addChanges(first, then.values());

export const removeLayerChangesInPlace = (diff: Map<string, CellChange>, layer: LayerId): void => {
  for (const [key, change] of diff) {
    if (change.layer === layer) diff.delete(key);
  }
};

export const removeLayerChanges = (diff: CellDiff, layer: LayerId): CellDiff => {
  const result = new Map(diff);
  removeLayerChangesInPlace(result, layer);
  return result.size === diff.size ? diff : result;
};
