import { type CellChange, type Command, applyChanges, changeKey } from './command';
import { type GridMap, cellEquals, findLayer, getCell, isInside } from './model';

export interface Rebased {
  readonly map: GridMap;
  /** The pending commands as they apply to the remote map, without no-op changes. */
  readonly commands: readonly Command[];
  /** Cells where a local change replaced a different remote change. */
  readonly overwritten: number;
}

/**
 * Reapplies unsaved local commands on top of a newer remote map. Local changes win: a cell
 * changed remotely to something other than the command's `before` is overwritten.
 */
export const rebase = (remote: GridMap, pending: readonly Command[]): Rebased => {
  const changedCells = new Map<string, CellChange>();
  for (const command of pending) {
    for (const change of command.changes) {
      const key = changeKey(change.layer, change.x, change.y);
      const first = changedCells.get(key) ?? change;
      if (cellEquals(first.before, change.after)) changedCells.delete(key);
      else changedCells.set(key, first);
    }
  }

  let map = remote;
  let overwritten = 0;
  const commands: Command[] = [];
  for (const command of pending) {
    const changes: CellChange[] = [];
    for (const change of command.changes) {
      if (!changedCells.has(changeKey(change.layer, change.x, change.y))) continue;
      if (findLayer(map, change.layer) == null || !isInside(map, change.x, change.y)) continue;
      const current = getCell(map, change.layer, change.x, change.y);
      if (cellEquals(current, change.after)) continue;
      if (!cellEquals(current, change.before)) overwritten++;
      changes.push({ ...change, before: current });
    }
    if (changes.length === 0) continue;
    map = applyChanges(map, changes);
    commands.push({ kind: command.kind, changes });
  }
  return { map, commands, overwritten };
};
