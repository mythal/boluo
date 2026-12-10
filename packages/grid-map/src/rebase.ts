import { type CellChange, applyChanges, changeKey } from './command';
import { type CellDiff } from './diff';
import { type GridMap, cellEquals, findLayer, getCell, isInside } from './model';

export interface Rebased {
  readonly map: GridMap;
  readonly diff: CellDiff;
  readonly overwritten: number;
}

/** Local changes win over remote ones to the same cell. */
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
