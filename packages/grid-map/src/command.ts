import {
  type Cell,
  type CellKey,
  type GridMap,
  type Layer,
  type LayerId,
  cellEquals,
  cellKey,
  getCell,
  getLayer,
  normalizeCell,
} from './model';

/**
 * Commands record results, not intents, so that a change conflicts with someone else's edit
 * exactly when its `before` no longer matches the map.
 */
export interface CellChange {
  readonly layer: LayerId;
  readonly x: number;
  readonly y: number;
  readonly before: Cell | null;
  readonly after: Cell | null;
}

export type CommandKind = 'paint' | 'text' | 'erase' | 'fill' | 'clear' | 'move' | 'copy';

export interface Command {
  readonly kind: CommandKind;
  readonly changes: readonly CellChange[];
}

export const applyChanges = (map: GridMap, changes: readonly CellChange[]): GridMap => {
  if (changes.length === 0) return map;
  const touched = new Map<LayerId, Record<CellKey, Cell>>();
  for (const change of changes) {
    let cells = touched.get(change.layer);
    if (cells == null) {
      cells = { ...getLayer(map, change.layer).cells };
      touched.set(change.layer, cells);
    }
    const key = cellKey(change.x, change.y);
    if (change.after == null) {
      delete cells[key];
    } else {
      cells[key] = change.after;
    }
  }
  const layers = map.layers.map((layer): Layer => {
    const cells = touched.get(layer.id);
    return cells == null ? layer : { ...layer, cells };
  });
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

export class ChangeSet {
  private readonly entries = new Map<string, CellChange>();

  constructor(private readonly base: GridMap) {}

  get(layer: LayerId, x: number, y: number): Cell | null {
    const entry = this.entries.get(changeKey(layer, x, y));
    if (entry != null) return entry.after;
    return getCell(this.base, layer, x, y);
  }

  set(layer: LayerId, x: number, y: number, after: Cell | null): void {
    const key = changeKey(layer, x, y);
    const existing = this.entries.get(key);
    const before = existing ? existing.before : getCell(this.base, layer, x, y);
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

export const changeKey = (layer: LayerId, x: number, y: number) => `${layer}:${x},${y}`;
