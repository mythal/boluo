import type { Command } from './command';
import {
  type CommandAllowed,
  type History,
  emptyHistory,
  execute as executeHistory,
  redo as redoHistory,
  undo as undoHistory,
} from './history';
import type { MapLogEntry } from './log';
import { type GridMap, gridMapEquals } from './model';
import { type ResizeAnchor, resizeGridMap } from './operations';
import { applyLogEntryToMap } from './steps';

export interface GridMapSnapshot {
  readonly map: GridMap;
  readonly history: History;
  readonly isLocked: boolean;
}

export interface ReadonlyGridMapStore {
  readonly writable: false;
  getSnapshot: () => GridMapSnapshot;
  subscribe: (listener: () => void) => () => void;
}

export interface WritableGridMapStore {
  readonly writable: true;
  getSnapshot: () => GridMapSnapshot;
  subscribe: (listener: () => void) => () => void;
  /** Runs `command` only when `base` is still the current map. Returns the applied command or null. */
  execute: (base: GridMap, command: Command) => Command | null;
  undo: (isAllowed: CommandAllowed) => Command | null;
  redo: (isAllowed: CommandAllowed) => Command | null;
  resize: (width: number, height: number, anchor?: ResizeAnchor) => void;
  appendLog: (entry: MapLogEntry, immediate?: boolean) => void;
}

export type GridMapStore = WritableGridMapStore | ReadonlyGridMapStore;

export interface LocalGridMapStoreOptions {
  readonly onChange?: (map: GridMap) => void;
}

export interface LocalGridMapStore extends WritableGridMapStore {
  replaceMap: (map: GridMap, history?: History) => void;
  setLocked: (locked: boolean) => void;
}

export const createLocalGridMapStore = (
  initialMap: GridMap,
  options: LocalGridMapStoreOptions = {},
): LocalGridMapStore => {
  let snapshot: GridMapSnapshot = { map: initialMap, history: emptyHistory, isLocked: false };
  const listeners = new Set<() => void>();
  const update = (next: GridMapSnapshot) => {
    const mapChanged = next.map !== snapshot.map;
    if (!mapChanged && next.history === snapshot.history && next.isLocked === snapshot.isLocked) {
      return;
    }
    snapshot = next;
    for (const listener of listeners) listener();
    if (mapChanged) options.onChange?.(snapshot.map);
  };
  return {
    writable: true,
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    execute: (base, command) => {
      if (snapshot.isLocked || base !== snapshot.map) return null;
      if (command.layerOp == null && command.changes.length === 0) return null;
      const edited = executeHistory(snapshot.map, snapshot.history, command);
      update({ ...snapshot, map: edited.map, history: edited.history });
      return command;
    },
    undo: (isAllowed) => {
      if (snapshot.isLocked) return null;
      const edited = undoHistory(snapshot.map, snapshot.history, isAllowed);
      if (edited == null) return null;
      update({ ...snapshot, map: edited.map, history: edited.history });
      return edited.command;
    },
    redo: (isAllowed) => {
      if (snapshot.isLocked) return null;
      const edited = redoHistory(snapshot.map, snapshot.history, isAllowed);
      if (edited == null) return null;
      update({ ...snapshot, map: edited.map, history: edited.history });
      return edited.command;
    },
    resize: (width, height, anchor) => {
      if (snapshot.isLocked) return;
      const next = resizeGridMap(snapshot.map, width, height, anchor);
      if (next === snapshot.map) return;
      update({ ...snapshot, map: next, history: emptyHistory });
    },
    appendLog: (entry) => {
      update({ ...snapshot, map: applyLogEntryToMap(snapshot.map, entry) });
    },
    replaceMap: (map, history) => {
      const resized =
        map.grid !== snapshot.map.grid ||
        map.width !== snapshot.map.width ||
        map.height !== snapshot.map.height;
      const nextHistory = history ?? (resized ? emptyHistory : snapshot.history);
      if (gridMapEquals(snapshot.map, map)) {
        update({ ...snapshot, history: nextHistory });
        return;
      }
      update({ ...snapshot, map, history: nextHistory });
    },
    setLocked: (isLocked) => {
      update({ ...snapshot, isLocked });
    },
  };
};

export const createReadonlyGridMapStore = (
  getMap: () => GridMap,
  subscribe: (listener: () => void) => () => void,
): ReadonlyGridMapStore => {
  let cached: GridMapSnapshot = { map: getMap(), history: emptyHistory, isLocked: false };
  return {
    writable: false,
    getSnapshot: () => {
      const map = getMap();
      if (map !== cached.map) {
        cached = { map, history: emptyHistory, isLocked: false };
      }
      return cached;
    },
    subscribe,
  };
};
