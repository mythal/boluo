import { type CellChange, changeKey } from './command';
import { cellEquals } from './model';

/**
 * The net change to each cell, keyed by `changeKey`: `before` is the cell before the first
 * change, and `after` the cell after the last. Cells that end as they began are absent.
 */
export type CellDiff = ReadonlyMap<string, CellChange>;

export const emptyDiff: CellDiff = new Map();

/** The diff of applying `changes` after `diff`. */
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

/** The diff of applying `first`, then `then`. */
export const composeDiffs = (first: CellDiff, then: CellDiff): CellDiff =>
  then.size === 0 ? first : addChanges(first, then.values());
