import { type Side, type WallStyle, SIDE_NEIGHBORS, boxGlyph, wallCharacter } from '../boxDrawing';
import { ChangeSet, type Command } from '../command';
import { type GridKind, isHexGrid, line, neighbors } from '../geometry';
import {
  type HexEdge,
  hexDirection,
  hexWallCharacter,
  hexWallGlyph,
  oppositeHexEdge,
} from '../hexWall';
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
  isMaskedAbove,
} from '../model';
import { patchCell } from '../operations';
import type { Selection } from '../selection';
import { type Layout, type Pixel } from './layout';
import { type View } from './state';

export type WallOperation = 'draw' | 'remove';

export interface WallStroke {
  readonly tool: 'wall';
  readonly operation: WallOperation;
  readonly style: WallStyle;
  readonly fg: Color;
}

type Axis = 'x' | 'y';
export type HexAxis = 0 | 1 | 2;

export interface WallPath {
  readonly points: readonly (Point | null)[];
  readonly axis: Axis | null;
  readonly hexAxis?: HexAxis | null;
}

const otherAxis = (axis: Axis): Axis => (axis === 'x' ? 'y' : 'x');

const samePoint = (a: Point | null | undefined, b: Point) => a?.x === b.x && a.y === b.y;

const breakWallPath = (path: WallPath): WallPath =>
  path.points.at(-1) == null ? path : { points: [...path.points, null], axis: null, hexAxis: null };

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

export const extendHexWallPath = (
  map: Pick<GridMap, 'grid' | 'width' | 'height'>,
  layout: Layout,
  view: View,
  path: WallPath,
  pointer: Pixel | null,
  lockAxis: boolean,
): WallPath => {
  if (pointer == null) return breakWallPath(path);
  const rawTarget = layout.cellAt(view, pointer.x, pointer.y);
  const outside = !isInside(map, rawTarget.x, rawTarget.y);

  const last = path.points.at(-1);
  if (last == null) {
    return outside
      ? breakWallPath(path)
      : { points: [...path.points, rawTarget], axis: null, hexAxis: null };
  }
  if (samePoint(last, rawTarget)) return path;

  let hexAxis = path.hexAxis ?? null;
  if (hexAxis == null) {
    const prev = path.points.at(-2);
    if (prev != null) {
      const edge = hexDirection(map.grid, prev, last);
      if (edge != null) hexAxis = (edge % 3) as HexAxis;
    }
  }

  let target = rawTarget;
  if (lockAxis) {
    if (hexAxis == null) {
      const firstStep = line(map.grid, last, rawTarget)[1];
      if (firstStep != null) {
        const edge = hexDirection(map.grid, last, firstStep);
        if (edge != null) hexAxis = (edge % 3) as HexAxis;
      }
    }
    if (hexAxis != null) {
      const origin = layout.center(view, last);
      const axisNeighbor = neighbors(map.grid, last)[hexAxis]!;
      const axisPoint = layout.center(view, axisNeighbor);
      const ax = axisPoint.x - origin.x;
      const ay = axisPoint.y - origin.y;
      const lenSq = ax * ax + ay * ay;
      if (lenSq > 0) {
        const proj = ((pointer.x - origin.x) * ax + (pointer.y - origin.y) * ay) / lenSq;
        const projected = layout.cellAt(view, origin.x + ax * proj, origin.y + ay * proj);
        if (samePoint(last, projected)) {
          return outside ? breakWallPath(path) : { ...path, hexAxis };
        }
        target = projected;
      }
    }
  }

  const points = [...path.points];
  for (const next of line(map.grid, last, target).slice(1)) {
    if (!isInside(map, next.x, next.y)) break;
    if (samePoint(points.at(-2), next)) points.pop();
    else points.push(next);
  }
  if (outside) {
    return { points: [...points, null], axis: null, hexAxis: null };
  }
  if (!lockAxis) {
    const end = points.at(-1);
    const before = points.at(-2);
    const edge = end != null && before != null ? hexDirection(map.grid, before, end) : null;
    hexAxis = edge == null ? null : ((edge % 3) as HexAxis);
  }
  return { points, axis: null, hexAxis };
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

export const acceptsWallStroke = (
  stroke: WallStroke,
  text: string,
  grid: GridKind = 'square',
): boolean => {
  const hasWall = isHexGrid(grid) ? hexWallGlyph(grid, text) != null : wallGlyph(text) != null;
  return hasWall || (stroke.operation === 'draw' && text === '');
};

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

interface HexWallNode {
  readonly point: Point;
  readonly cell: Cell | null;
  readonly style: WallStyle;
  readonly originalEdges: readonly HexEdge[];
  readonly edges: Set<HexEdge>;
}

const readHexNode = (grid: GridKind, layer: Layer, point: Point, style: WallStyle): HexWallNode => {
  const cell = layer.cells[cellKey(point.x, point.y)] ?? null;
  const glyph = hexWallGlyph(grid, cell?.text ?? '');
  const edges = glyph?.edges ?? [];
  let nextStyle = style;
  if (glyph != null) {
    nextStyle = glyph.style;
    if (glyph.style === 'light' && style === 'rounded') nextStyle = style;
  }
  return {
    point,
    cell,
    style: nextStyle,
    originalEdges: edges,
    edges: new Set(edges),
  };
};

const hexWallCommand = (
  map: GridMap,
  layerId: Layer['id'],
  layer: Layer,
  stroke: WallStroke,
  points: WallPath['points'],
  selection: Selection,
  gmMode: boolean,
): Command | null => {
  const nodes = new Map<CellKey, HexWallNode>();
  const nodeAt = (point: Point): HexWallNode | null => {
    const key = cellKey(point.x, point.y);
    if (
      !isInside(map, point.x, point.y) ||
      (selection.size > 0 && !selection.has(key)) ||
      isMaskedAbove(map.layers, layerId, point.x, point.y, gmMode) ||
      !acceptsWallStroke(stroke, layer.cells[key]?.text ?? '', map.grid)
    ) {
      return null;
    }
    const existing = nodes.get(key);
    if (existing) return existing;
    const node = readHexNode(map.grid, layer, point, stroke.style);
    nodes.set(key, node);
    return node;
  };
  let previous: HexWallNode | null = null;
  for (const point of points) {
    const next = point == null ? null : nodeAt(point);
    if (previous != null && next != null) {
      const edge = hexDirection(map.grid, previous.point, next.point);
      if (edge != null) {
        const opposite = oppositeHexEdge(edge);
        if (stroke.operation === 'draw') {
          previous.edges.add(edge);
          next.edges.add(opposite);
        } else if (previous.edges.has(edge) && next.edges.has(opposite)) {
          previous.edges.delete(edge);
          next.edges.delete(opposite);
        }
      }
    }
    previous = next;
  }
  const changes = new ChangeSet(map);
  for (const { point, cell, style, edges, originalEdges } of nodes.values()) {
    if (edges.size === originalEdges.length && originalEdges.every((edge) => edges.has(edge))) {
      continue;
    }
    const text = hexWallCharacter(map.grid, style, edges);
    const fg = cell?.text ? cell.fg : stroke.fg;
    changes.set(layerId, point.x, point.y, patchCell(cell, { text, fg }));
  }
  return changes.toCommand(stroke.operation === 'draw' ? 'text' : 'erase');
};

export const wallCommand = (
  map: GridMap,
  layerId: Layer['id'],
  stroke: WallStroke,
  points: WallPath['points'],
  selection: Selection,
  gmMode: boolean,
): Command | null => {
  const layer = findLayer(map, layerId);
  if (layer == null) return null;
  if (isHexGrid(map.grid)) {
    return hexWallCommand(map, layerId, layer, stroke, points, selection, gmMode);
  }
  const nodes = new Map<CellKey, WallNode>();
  const nodeAt = (point: Point): WallNode | null => {
    const key = cellKey(point.x, point.y);
    if (
      !isInside(map, point.x, point.y) ||
      (selection.size > 0 && !selection.has(key)) ||
      isMaskedAbove(map.layers, layerId, point.x, point.y, gmMode) ||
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
