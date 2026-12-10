import { type Command, applyCommand, invertCommand } from './command';
import { type GridMap } from './model';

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
  readonly command: Command;
}

export const execute = (map: GridMap, history: History, command: Command): Edited => ({
  map: applyCommand(map, command),
  history: { past: [...history.past, command].slice(-HISTORY_LIMIT), future: [] },
});

export const undo = (map: GridMap, history: History): HistoryEdit | null => {
  const last = history.past.at(-1);
  if (last == null) return null;
  const command = invertCommand(last);
  return {
    map: applyCommand(map, command),
    history: { past: history.past.slice(0, -1), future: [last, ...history.future] },
    command,
  };
};

export const redo = (map: GridMap, history: History): HistoryEdit | null => {
  const command = history.future[0];
  if (command == null) return null;
  return {
    map: applyCommand(map, command),
    history: { past: [...history.past, command], future: history.future.slice(1) },
    command,
  };
};
