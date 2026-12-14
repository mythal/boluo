import { type Side, type WallStyle, SIDE_NEIGHBORS, boxGlyph, wallCharacter } from '../boxDrawing';
import { ChangeSet, type Command } from '../command';
import {
  type Cell,
  type CellKey,
  type Color,
  type GridMap,
  type Layer,
  type MapDimensions,
  type Point,
  cellKey,
  findLayer,
  isInside,
} from '../model';
import { patchCell } from '../operations';
import type { Selection } from '../selection';

export type WallOperation = 'draw' | 'remove';

export interface WallStroke {
  readonly tool: 'wall';
  readonly operation: WallOperation;
  readonly style: WallStyle;
  readonly fg: Color;
}

type Axis = 'x' | 'y';

export interface WallPath {
  readonly points: readonly (Point | null)[];
  readonly axis: Axis | null;
}

const otherAxis = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x');

const samePoint = (a: Point | null | undefined, b: Point) => a?.x === b.x && a.y === b.y;

const breakWallPath = (path: WallPath): WallPath =>
  path.points.at(-1) == null ? path : { points: [...path.points, null], axis: null };

const exitFraction = (from: number, to: number, limit: number): number => {
  if (to < 0) return from / (from - to);
  if (to >= limit) return (limit - from) / (to - from);
  return 1;
};

// Pointer coordinates are in cell units from the map's top-left corner.
export const extendWallPath = (
  map: MapDimensions,
  path: WallPath,
  previous: Point,
  pointer: Point | null,
  lockAxis: boolean,
): WallPath => {
  if (pointer == null) return breakWallPath(path);

  const last = path.points.at(-1);
  const outside = !isInside(map, pointer.x, pointer.y);
  if (outside && (last == null || !isInside(map, previous.x, previous.y))) {
    return breakWallPath(path);
  }
  const motion = { x: pointer.x - previous.x, y: pointer.y - previous.y };
  const fraction = outside
    ? Math.min(
        exitFraction(previous.x, pointer.x, map.width),
        exitFraction(previous.y, pointer.y, map.height),
      )
    : 1;
  const end = outside
    ? { x: previous.x + motion.x * fraction, y: previous.y + motion.y * fraction }
    : pointer;
  const target = {
    x: Math.max(0, Math.min(map.width - 1, Math.floor(end.x))),
    y: Math.max(0, Math.min(map.height - 1, Math.floor(end.y))),
  };
  if (last == null) return { points: [...path.points, target], axis: null };

  const dominant = Math.abs(motion.x) >= Math.abs(motion.y) ? 'x' : 'y';
  let axis = path.axis ?? dominant;
  const across = otherAxis(axis);
  // Let the pointer cross the cell boundary by a quarter cell before turning.
  if (
    !lockAxis &&
    Math.abs(motion[across]) > Math.abs(motion[axis]) * 1.25 &&
    Math.abs(end[across] - (last[across] + 0.5)) >= 0.75
  ) {
    axis = across;
  }
  const destination = target[axis];
  if (destination === last[axis]) return outside ? breakWallPath(path) : path;

  const points = [...path.points];
  const step = Math.sign(destination - last[axis]);
  for (let value = last[axis] + step; value !== destination + step; value += step) {
    const next = { ...last, [axis]: value };
    if (samePoint(points.at(-2), next)) points.pop();
    else points.push(next);
  }
  if (outside) {
    points.push(null);
    return { points, axis: null };
  }
  return { points, axis };
};

const direction = (from: Point, to: Point): Side | null => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && Math.abs(dy) === 1) return dy < 0 ? 'up' : 'down';
  if (dy === 0 && Math.abs(dx) === 1) return dx < 0 ? 'left' : 'right';
  return null;
};

const wallGlyph = (text: string) => {
  const glyph = boxGlyph(text);
  return glyph?.kind === 'diagonal' ? null : glyph;
};

export const acceptsWallStroke = (stroke: WallStroke, text: string): boolean =>
  wallGlyph(text) != null || (stroke.operation === 'draw' && text === '');

interface WallNode {
  readonly point: Point;
  readonly cell: Cell | null;
  readonly style: WallStyle;
  readonly originalArms: readonly Side[];
  readonly arms: Set<Side>;
}

const readNode = (layer: Layer, point: Point, style: WallStyle): WallNode => {
  const cell = layer.cells[cellKey(point.x, point.y)] ?? null;
  const glyph = wallGlyph(cell?.text ?? '');
  const arms = glyph?.arms ?? [];
  let nextStyle = style;
  if (glyph?.kind === 'arms') {
    nextStyle = glyph.weight;
    if (glyph.weight === 'light' && style === 'rounded') nextStyle = style;
  } else if (glyph?.kind === 'arc') {
    nextStyle = 'rounded';
  }
  return {
    point,
    cell,
    style: nextStyle,
    originalArms: arms,
    arms: new Set(arms),
  };
};

export const wallCommand = (
  map: GridMap,
  layerId: Layer['id'],
  stroke: WallStroke,
  points: WallPath['points'],
  selection: Selection,
): Command | null => {
  const layer = findLayer(map, layerId);
  if (map.grid !== 'square' || layer == null) return null;
  const nodes = new Map<CellKey, WallNode>();
  const nodeAt = (point: Point): WallNode | null => {
    const key = cellKey(point.x, point.y);
    if (
      !isInside(map, point.x, point.y) ||
      (selection.size > 0 && !selection.has(key)) ||
      !acceptsWallStroke(stroke, layer.cells[key]?.text ?? '')
    ) {
      return null;
    }
    const existing = nodes.get(key);
    if (existing) return existing;
    const node = readNode(layer, point, stroke.style);
    nodes.set(key, node);
    return node;
  };
  let previous: WallNode | null = null;
  for (const point of points) {
    const next = point == null ? null : nodeAt(point);
    if (previous != null && next != null) {
      const side = direction(previous.point, next.point);
      if (side != null) {
        const { opposite } = SIDE_NEIGHBORS[side];
        if (stroke.operation === 'draw') {
          previous.arms.add(side);
          next.arms.add(opposite);
        } else if (previous.arms.has(side) && next.arms.has(opposite)) {
          previous.arms.delete(side);
          next.arms.delete(opposite);
        }
      }
    }
    previous = next;
  }
  const changes = new ChangeSet(map);
  for (const { point, cell, style, arms, originalArms } of nodes.values()) {
    if (arms.size === originalArms.length && originalArms.every((side) => arms.has(side))) {
      continue;
    }
    const text = wallCharacter(style, arms);
    const fg = cell?.text ? cell.fg : stroke.fg;
    changes.set(layerId, point.x, point.y, patchCell(cell, { text, fg }));
  }
  return changes.toCommand(stroke.operation === 'draw' ? 'text' : 'erase');
};
