import {
  type Command,
  type LayerOp,
  applyCommand,
  applyLayerOp,
  invertCommand,
  resolveLayerOp,
} from './command';
import {
  type GridMap,
  cellEquals,
  findLayer,
  getCell,
  isInside,
  layerEquals,
  layerMetaMatches,
} from './model';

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

export type HistoryStep = 'undo' | 'redo';

export interface HistoryEdit extends Edited {
  readonly command: Command | null;
}

export const execute = (map: GridMap, history: History, command: Command): Edited => ({
  map: applyCommand(map, command),
  history: { past: [...history.past, command].slice(-HISTORY_LIMIT), future: [] },
});

const applicableLayerOp = (map: GridMap, op: LayerOp): LayerOp | null => {
  if (op.type === 'update') {
    const layer = findLayer(map, op.id);
    if (layer == null || !layerMetaMatches(layer, op.before)) return null;
  } else if (op.type === 'remove') {
    const layer = findLayer(map, op.layer.id);
    if (layer == null || !layerEquals(layer, op.layer)) return null;
  } else if (op.type === 'move') {
    if (map.layers[op.from]?.id !== op.id) return null;
  } else if (op.type === 'setDefault') {
    if (map.defaultLayer !== op.before) return null;
  }
  return resolveLayerOp(map, op);
};

/** Keeps only changes to cells that still hold `before`, so others' later edits survive. */
const stillApplicable = (map: GridMap, command: Command): Command | null => {
  let layerOp: LayerOp | undefined;
  let base = map;
  if (command.layerOp != null) {
    const validOp = applicableLayerOp(map, command.layerOp);
    if (validOp == null) return null;
    layerOp = validOp;
    base = applyLayerOp(map, validOp);
  }
  const changes = command.changes.filter(
    (change) =>
      findLayer(base, change.layer) != null &&
      isInside(base, change.x, change.y) &&
      cellEquals(getCell(base, change.layer, change.x, change.y), change.before),
  );
  if (layerOp == null && changes.length === 0) return null;
  return { kind: command.kind, changes, ...(layerOp != null && { layerOp }) };
};

export type CommandAllowed = (map: GridMap, command: Command) => boolean;

interface ScanResult {
  readonly candidate: Command | null;
  readonly skipped: number;
}

/** Finds the first entry that still applies. Stops there, without a candidate, if disallowed. */
const scan = (
  map: GridMap,
  length: number,
  commandAt: (index: number) => Command,
  isAllowed?: CommandAllowed,
): ScanResult => {
  for (let skipped = 0; skipped < length; skipped++) {
    const candidate = stillApplicable(map, commandAt(skipped));
    if (candidate == null) continue;
    const allowed = isAllowed == null || isAllowed(map, candidate);
    return { candidate: allowed ? candidate : null, skipped };
  }
  return { candidate: null, skipped: length };
};

const scanUndo = (map: GridMap, past: readonly Command[], isAllowed?: CommandAllowed) =>
  scan(map, past.length, (index) => invertCommand(past[past.length - 1 - index]!), isAllowed);

const scanRedo = (map: GridMap, future: readonly Command[], isAllowed?: CommandAllowed) =>
  scan(map, future.length, (index) => future[index]!, isAllowed);

export const peekUndo = (
  map: GridMap,
  history: History,
  isAllowed?: CommandAllowed,
): Command | null => scanUndo(map, history.past, isAllowed).candidate;

export const peekRedo = (
  map: GridMap,
  history: History,
  isAllowed?: CommandAllowed,
): Command | null => scanRedo(map, history.future, isAllowed).candidate;

export const undo = (
  map: GridMap,
  history: History,
  isAllowed?: CommandAllowed,
): HistoryEdit | null => {
  const { candidate, skipped } = scanUndo(map, history.past, isAllowed);
  if (candidate == null) {
    if (skipped === 0) return null;
    return {
      map,
      history: { past: history.past.slice(0, -skipped), future: history.future },
      command: null,
    };
  }
  return {
    map: applyCommand(map, candidate),
    history: {
      past: history.past.slice(0, -(skipped + 1)),
      future: [invertCommand(candidate), ...history.future],
    },
    command: candidate,
  };
};

export const redo = (
  map: GridMap,
  history: History,
  isAllowed?: CommandAllowed,
): HistoryEdit | null => {
  const { candidate, skipped } = scanRedo(map, history.future, isAllowed);
  if (candidate == null) {
    if (skipped === 0) return null;
    return {
      map,
      history: { past: history.past, future: history.future.slice(skipped) },
      command: null,
    };
  }
  return {
    map: applyCommand(map, candidate),
    history: {
      past: [...history.past, candidate],
      future: history.future.slice(skipped + 1),
    },
    command: candidate,
  };
};
