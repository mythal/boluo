import { type Command, applyCommand, invertCommand } from './command';
import { type GridMap, cellEquals, findLayer, getCell, isInside } from './model';

export const HISTORY_LIMIT = 200;

export interface History {
  readonly past: readonly Command[];
  readonly future: readonly Command[];
}

export const emptyHistory: History = { past: [], future: [] };

export interface Edited {
  readonly map: GridMap;
  readonly history: History;
}

interface HistoryEdit extends Edited {
  readonly command: Command | null;
}

export const execute = (map: GridMap, history: History, command: Command): Edited => ({
  map: applyCommand(map, command),
  history: { past: [...history.past, command].slice(-HISTORY_LIMIT), future: [] },
});

/** Keeps only changes to cells that still hold `before`, so others' later edits survive. */
const stillApplicable = (map: GridMap, command: Command): Command | null => {
  const changes = command.changes.filter(
    (change) =>
      findLayer(map, change.layer) != null &&
      isInside(map, change.x, change.y) &&
      cellEquals(getCell(map, change.layer, change.x, change.y), change.before),
  );
  return changes.length === 0 ? null : { kind: command.kind, changes };
};

/** Entries whose cells have all changed since are dropped. */
export const undo = (map: GridMap, history: History): HistoryEdit | null => {
  if (history.past.length === 0) return null;
  let past = history.past;
  while (past.length > 0) {
    const last = past.at(-1)!;
    past = past.slice(0, -1);
    const command = stillApplicable(map, invertCommand(last));
    if (command == null) continue;
    return {
      map: applyCommand(map, command),
      history: { past, future: [invertCommand(command), ...history.future] },
      command,
    };
  }
  return { map, history: { past, future: history.future }, command: null };
};

export const redo = (map: GridMap, history: History): HistoryEdit | null => {
  if (history.future.length === 0) return null;
  let future = history.future;
  while (future.length > 0) {
    const next = future[0]!;
    future = future.slice(1);
    const command = stillApplicable(map, next);
    if (command == null) continue;
    return {
      map: applyCommand(map, command),
      history: { past: [...history.past, command], future },
      command,
    };
  }
  return { map, history: { past: history.past, future }, command: null };
};
