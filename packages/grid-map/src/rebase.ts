import { type CellChange, applyChanges, changeKey } from './command';
import { type CellDiff } from './diff';
import { type GridMap, cellEquals, findLayer, getCell, isInside } from './model';

export interface Rebased {
  readonly map: GridMap;
  /** The unsaved changes as they apply to the remote map. */
  readonly diff: CellDiff;
  /** Cells where a local change replaced a different remote change. */
  readonly overwritten: number;
}

/**
 * Reapplies unsaved local changes on top of a newer remote map. Local changes win: a cell
 * changed remotely to something other than the change's `before` is overwritten.
 */
export const rebase = (remote: GridMap, unsaved: CellDiff): Rebased => {
  const changes: CellChange[] = [];
  const diff = new Map<string, CellChange>();
  let overwritten = 0;
  for (const change of unsaved.values()) {
    if (findLayer(remote, change.layer) == null || !isInside(remote, change.x, change.y)) continue;
    const current = getCell(remote, change.layer, change.x, change.y);
    if (cellEquals(current, change.after)) continue;
    if (!cellEquals(current, change.before)) overwritten++;
    const rebased = { ...change, before: current };
    changes.push(rebased);
    diff.set(changeKey(change.layer, change.x, change.y), rebased);
  }
  return { map: applyChanges(remote, changes), diff, overwritten };
};
