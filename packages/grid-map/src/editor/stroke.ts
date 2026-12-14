import { ChangeSet, type Command, type CommandKind } from '../command';
import {
  type Cell,
  type CellKey,
  type Color,
  type GridMap,
  type LayerId,
  type Point,
  cellEquals,
  cellKey,
  findLayer,
  getCell,
  isInside,
  parseCellKey,
} from '../model';
import { type BrushShape, type CellPatch, patchCell } from '../operations';

export type Stroke =
  | {
      readonly tool: 'brush';
      readonly patch: CellPatch;
      readonly brushSize: number;
      readonly brushShape: BrushShape;
    }
  | { readonly tool: 'eraser'; readonly brushSize: number; readonly brushShape: BrushShape }
  | { readonly tool: 'text'; readonly text: string; readonly fg: Color; readonly badge: string };

const STROKE_COMMANDS: Record<Stroke['tool'], CommandKind> = {
  brush: 'paint',
  eraser: 'erase',
  text: 'text',
};

export interface StrokeTrace {
  readonly stroke: Stroke;
  readonly layer: LayerId;
  readonly touchedAs: ReadonlyMap<CellKey, Cell | null>;
}

export const startTrace = (stroke: Stroke, layer: LayerId): StrokeTrace => ({
  stroke,
  layer,
  touchedAs: new Map(),
});

export const traceStroke = (
  map: GridMap,
  trace: StrokeTrace,
  cells: readonly Point[],
): StrokeTrace => {
  const touchedAs = new Map(trace.touchedAs);
  for (const { x, y } of cells) {
    const key = cellKey(x, y);
    if (!touchedAs.has(key)) touchedAs.set(key, getCell(map, trace.layer, x, y));
  }
  return touchedAs.size === trace.touchedAs.size ? trace : { ...trace, touchedAs };
};

const strokePatch = (stroke: Stroke): CellPatch | null => {
  switch (stroke.tool) {
    case 'brush':
      return stroke.patch;
    case 'eraser':
      return null;
    case 'text':
      return stroke.text === ''
        ? { badge: stroke.badge }
        : { text: stroke.text, badge: stroke.badge, fg: stroke.fg };
  }
};

/**
 * Patches merge with what others changed in the same cell. Erasing a whole cell cannot, so it
 * skips cells that changed since the stroke touched them.
 */
export const strokeCommand = (
  map: GridMap,
  { stroke, layer, touchedAs }: StrokeTrace,
): Command | null => {
  if (findLayer(map, layer) == null) return null;
  const patch = strokePatch(stroke);
  const changes = new ChangeSet(map);
  for (const [key, touchedCell] of touchedAs) {
    const { x, y } = parseCellKey(key);
    if (!isInside(map, x, y)) continue;
    const current = getCell(map, layer, x, y);
    if (patch != null) {
      changes.set(layer, x, y, patchCell(current, patch));
    } else if (cellEquals(current, touchedCell)) {
      changes.set(layer, x, y, null);
    }
  }
  return changes.toCommand(STROKE_COMMANDS[stroke.tool]);
};
