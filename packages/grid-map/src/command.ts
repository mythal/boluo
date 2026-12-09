import {
  type Cell,
  type CellKey,
  type GridMap,
  type Layer,
  type LayerId,
  cellEquals,
  cellKey,
  normalizeCell,
} from './model';

/**
 * A change to one cell of one layer, with normalized cells.
 *
 * Commands record results, not intents: "set these cells to these values",
 * never "move region A to B". This keeps undo, redo, and replaying local edits
 * on top of a newer version predictable: a change conflicts with someone else's
 * edit exactly when its `before` no longer matches the map.
 */
export interface CellChange {
  readonly layer: LayerId;
  readonly x: number;
  readonly y: number;
  readonly before: Cell | null;
  readonly after: Cell | null;
}

/** Used to name a command in the UI, e.g. "Undo Move Selection". */
export type CommandKind = 'paint' | 'text' | 'erase' | 'fill' | 'clear' | 'move' | 'copy';

export interface Command {
  readonly kind: CommandKind;
  readonly changes: readonly CellChange[];
}

export const applyChanges = (map: GridMap, changes: readonly CellChange[]): GridMap => {
  if (changes.length === 0) return map;
  const touched = new Map<LayerId, Record<CellKey, Cell>>();
  for (const change of changes) {
    let layer = touched.get(change.layer);
    if (layer == null) {
      layer = { ...map.layers[change.layer] };
      touched.set(change.layer, layer);
    }
    const key = cellKey(change.x, change.y);
    if (change.after == null) {
      delete layer[key];
    } else {
      layer[key] = change.after;
    }
  }
  const layers: Record<LayerId, Layer> = { ...map.layers };
  for (const [id, layer] of touched) {
    layers[id] = layer;
  }
  return { ...map, layers };
};

export const applyCommand = (map: GridMap, command: Command): GridMap =>
  applyChanges(map, command.changes);

export const invertCommand = (command: Command): Command => ({
  kind: command.kind,
  changes: command.changes
    .map((change) => ({ ...change, before: change.after, after: change.before }))
    .reverse(),
});

/**
 * Collects cell changes while a command is being built, e.g. during a brush stroke.
 *
 * Several writes to the same cell are merged: the first `before` and the last
 * `after` are kept. Changes that end up as no-ops are dropped.
 */
export class ChangeSet {
  private readonly entries = new Map<string, CellChange>();

  constructor(private readonly base: GridMap) {}

  /** The current value of a cell, including changes already recorded. */
  get(layer: LayerId, x: number, y: number): Cell | null {
    const entry = this.entries.get(changeKey(layer, x, y));
    if (entry != null) return entry.after;
    return this.base.layers[layer][cellKey(x, y)] ?? null;
  }

  set(layer: LayerId, x: number, y: number, after: Cell | null): void {
    const key = changeKey(layer, x, y);
    const existing = this.entries.get(key);
    const before = existing ? existing.before : (this.base.layers[layer][cellKey(x, y)] ?? null);
    this.entries.set(key, { layer, x, y, before, after: normalizeCell(after) });
  }

  changes(): CellChange[] {
    return [...this.entries.values()].filter((change) => !cellEquals(change.before, change.after));
  }

  toCommand(kind: CommandKind): Command | null {
    const changes = this.changes();
    return changes.length === 0 ? null : { kind, changes };
  }
}

const changeKey = (layer: LayerId, x: number, y: number) => `${layer}:${x},${y}`;
