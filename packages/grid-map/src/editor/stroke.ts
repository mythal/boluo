import { mixHexColors } from '@boluo/color';
import { type CellChange, ChangeSet, type Command, type CommandKind } from '../command';
import {
  type Cell,
  type CellKey,
  type Color,
  type GridMap,
  type Layer,
  type LayerId,
  type Point,
  canColorText,
  cellEquals,
  cellKey,
  findLayer,
  getCell,
  getVisibleCellParts,
  isInside,
  isLayerViewable,
  isMaskedAbove,
  parseCellKey,
} from '../model';
import { type GridKind } from '../geometry';
import { type BrushShape, type CellPatch, patchCell } from '../operations';
import type { Selection } from '../selection';
import { isPureFacingText, isWallText, setCellFacing } from '../text';
import { MAP_BACKGROUND } from './halo';
import { type WallPath, type WallStroke, acceptsWallStroke, wallCommand } from './wall';

export type CellStroke =
  | {
      readonly tool: 'brush';
      readonly patch: CellPatch;
      readonly brushSize: number;
      readonly brushShape: BrushShape;
    }
  | { readonly tool: 'eraser'; readonly brushSize: number; readonly brushShape: BrushShape }
  | { readonly tool: 'text'; readonly text: string; readonly fg: Color; readonly badge: string };

export type Stroke = CellStroke | WallStroke;

const STROKE_COMMANDS: Record<CellStroke['tool'], CommandKind> = {
  brush: 'paint',
  eraser: 'erase',
  text: 'text',
};

export const isCellStrokeTool = (tool: string): tool is CellStroke['tool'] =>
  Object.hasOwn(STROKE_COMMANDS, tool);

export interface CellStrokeTrace {
  readonly stroke: CellStroke;
  readonly layer: LayerId;
  readonly touchedAs: ReadonlyMap<CellKey, Cell | null>;
}

export interface WallStrokeTrace {
  readonly stroke: WallStroke;
  readonly layer: LayerId;
  readonly path: WallPath;
  readonly selection: Selection;
}

export type StrokeTrace = CellStrokeTrace | WallStrokeTrace;

export const startTrace = (stroke: CellStroke, layer: LayerId): CellStrokeTrace => ({
  stroke,
  layer,
  touchedAs: new Map(),
});

export const traceStroke = (
  map: GridMap,
  trace: CellStrokeTrace,
  cells: readonly Point[],
): CellStrokeTrace => {
  const touchedAs = new Map(trace.touchedAs);
  for (const { x, y } of cells) {
    const key = cellKey(x, y);
    if (!touchedAs.has(key)) touchedAs.set(key, getCell(map, trace.layer, x, y));
  }
  return touchedAs.size === trace.touchedAs.size ? trace : { ...trace, touchedAs };
};

export const hasUntouchedContent = (
  map: GridMap,
  { layer, touchedAs }: CellStrokeTrace,
  cells: readonly Point[],
): boolean =>
  cells.some(({ x, y }) => !touchedAs.has(cellKey(x, y)) && getCell(map, layer, x, y) != null);

const strokePatch = (stroke: CellStroke): CellPatch | null => {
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
  trace: StrokeTrace,
  gmMode: boolean,
): Command | null => {
  const target = findLayer(map, trace.layer);
  if (target == null || !isLayerViewable(target, gmMode)) return null;
  if ('path' in trace) {
    return wallCommand(map, trace.layer, trace.stroke, trace.path.points, trace.selection, gmMode);
  }
  const { stroke, layer, touchedAs } = trace;
  const pureFacing = stroke.tool === 'text' ? isPureFacingText(stroke.text, map.grid) : null;
  const patch = strokePatch(stroke);
  const changes = new ChangeSet(map);
  for (const [key, touchedCell] of touchedAs) {
    const { x, y } = parseCellKey(key);
    if (!isInside(map, x, y) || isMaskedAbove(map.layers, layer, x, y, gmMode)) continue;
    const current = getCell(map, layer, x, y);
    if (pureFacing != null && stroke.tool === 'text') {
      if (current != null && isWallText(current.text)) continue;
      const nextText = setCellFacing(current?.text ?? '', pureFacing, map.grid);
      changes.set(
        layer,
        x,
        y,
        patchCell(current, {
          text: nextText,
          ...(stroke.badge !== '' && { badge: stroke.badge }),
          fg: current?.fg ?? stroke.fg,
        }),
      );
    } else if (patch != null) {
      changes.set(layer, x, y, patchCell(current, patch));
    } else if (cellEquals(current, touchedCell)) {
      changes.set(layer, x, y, null);
    }
  }
  return changes.toCommand(STROKE_COMMANDS[stroke.tool]);
};

export const partitionStrokeCells = (
  stroke: Stroke,
  layer: Layer,
  selection: Selection,
  cells: readonly Point[],
  grid: GridKind,
  allLayers: readonly Layer[],
  gmMode: boolean,
) => {
  const allowed: Point[] = [];
  const blocked: Point[] = [];
  const coloringText = stroke.tool === 'brush' && stroke.patch.fg != null;
  const pureFacing = stroke.tool === 'text' && isPureFacingText(stroke.text, grid) != null;
  for (const point of cells) {
    const key = cellKey(point.x, point.y);
    const text = layer.cells[key]?.text ?? '';
    if (
      (selection.size > 0 && !selection.has(key)) ||
      isMaskedAbove(allLayers, layer.id, point.x, point.y, gmMode) ||
      (coloringText && !canColorText(text, grid)) ||
      (pureFacing && isWallText(text)) ||
      (stroke.tool === 'wall' && !acceptsWallStroke(stroke, text, grid))
    ) {
      blocked.push(point);
    } else {
      allowed.push(point);
    }
  }
  return { allowed, blocked };
};

export const hoverChanges = (
  map: GridMap,
  layers: readonly Layer[],
  stroke: CellStroke,
  layer: LayerId,
  cells: readonly Point[],
  gmMode: boolean,
): readonly CellChange[] => {
  const trace = traceStroke(map, startTrace(stroke, layer), cells);
  const command = strokeCommand(map, trace, gmMode);
  if (!command) return [];
  if (stroke.tool !== 'brush' || stroke.patch.bg == null) return command.changes;
  return command.changes.map((change) => {
    const { after, x, y } = change;
    if (after?.bg == null) return change;
    const base =
      getVisibleCellParts(layers, x, y, { stopAtMask: !gmMode, grid: map.grid })?.bg?.value ??
      MAP_BACKGROUND;
    const bg = mixHexColors(after.bg, base) ?? after.bg;
    return { ...change, after: { ...after, bg } };
  });
};
