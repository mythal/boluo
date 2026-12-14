import { clamp } from '@boluo/utils/number';
import { distanceToSegment, line } from '../geometry';
import { type GridMap, type MapDimensions, type Point, isInside } from '../model';
import type { LaserShapeOptions } from './laser';
import { type Layout, layoutFor } from './layout';
import type { View } from './state';

export const DEFAULT_CONE_ANGLE = 60;
export const MIN_CONE_ANGLE = 1;
export const MAX_CONE_ANGLE = 180;
export const coneHalfAngle = (degrees = DEFAULT_CONE_ANGLE): number => (degrees * Math.PI) / 360;
export const LASER_MAP_VIEW: View = { x: 0, y: 0, cellSize: 1 };
export type LaserMap = Pick<GridMap, 'grid' | 'width' | 'height'>;
export type LaserEndpoints = readonly [Point, Point];

const EPSILON = 1e-9;
const ORIGIN = { x: 0, y: 0 };
// Both square and hex cells fit within this distance of their centers.
const CELL_RADIUS_BOUND = Math.SQRT1_2;

const clampLaserCell = (map: MapDimensions, cell: Point): Point => ({
  x: clamp(cell.x, 0, map.width - 1),
  y: clamp(cell.y, 0, map.height - 1),
});

const laserCellAt = (layout: Layout, map: MapDimensions, point: Point): Point =>
  clampLaserCell(map, layout.cellAt(LASER_MAP_VIEW, point.x, point.y));

export type LaserAnchorKind = 'center' | 'vertex';

export const snapLaserAnchor = (
  layout: Layout,
  map: MapDimensions,
  point: Point,
  kind?: LaserAnchorKind,
): { readonly point: Point; readonly kind: LaserAnchorKind } => {
  const cell = laserCellAt(layout, map, point);
  const center = layout.center(LASER_MAP_VIEW, cell);
  if (kind === 'center') return { point: center, kind: 'center' };

  let nearest = center;
  let nearestKind: LaserAnchorKind = 'center';
  let nearestDistanceSq = Infinity;
  const consider = (anchor: Point, anchorKind: LaserAnchorKind) => {
    const distanceSq = (anchor.x - point.x) ** 2 + (anchor.y - point.y) ** 2;
    if (distanceSq < nearestDistanceSq) {
      nearest = anchor;
      nearestKind = anchorKind;
      nearestDistanceSq = distanceSq;
    }
  };
  for (const candidate of [cell, ...layout.edgeNeighbors(cell)]) {
    if (!isInside(map, candidate.x, candidate.y)) continue;
    if (kind == null) consider(layout.center(LASER_MAP_VIEW, candidate), 'center');
    for (const corner of layout.corners(LASER_MAP_VIEW, candidate)) consider(corner, 'vertex');
  }
  return { point: nearest, kind: nearestKind };
};

const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;

const coneNormals = ({ x, y }: Point, angle?: number): readonly Point[] => {
  const sine = Math.sin(coneHalfAngle(angle));
  const cosine = Math.cos(coneHalfAngle(angle));
  return [
    { x: sine * x - cosine * y, y: sine * y + cosine * x },
    { x: sine * x + cosine * y, y: sine * y - cosine * x },
  ];
};

const clipToPlane = (polygon: readonly Point[], normal: Point): readonly Point[] => {
  let previous = polygon.at(-1);
  if (previous == null) return polygon;
  let previousDistance = dot(previous, normal);
  const clipped: Point[] = [];
  for (const point of polygon) {
    const distance = dot(point, normal);
    if (previousDistance >= 0 !== distance >= 0) {
      const fraction = previousDistance / (previousDistance - distance);
      clipped.push({
        x: previous.x + fraction * (point.x - previous.x),
        y: previous.y + fraction * (point.y - previous.y),
      });
    }
    if (distance >= 0) clipped.push(point);
    previous = point;
    previousDistance = distance;
  }
  return clipped;
};

const overlapsDisk = (polygon: readonly Point[], radius: number): boolean => {
  let previous = polygon.at(-1);
  if (previous == null) return false;
  let doubleArea = 0;
  let positive = false;
  let negative = false;
  let edgeInside = false;
  for (const point of polygon) {
    // The cross product also tells which side of this edge contains the origin.
    const cross = previous.x * point.y - previous.y * point.x;
    doubleArea += cross;
    positive ||= cross > EPSILON;
    negative ||= cross < -EPSILON;
    edgeInside ||= distanceToSegment(ORIGIN, previous, point) < radius - EPSILON;
    previous = point;
  }
  return Math.abs(doubleArea) > EPSILON && (edgeInside || !(positive && negative));
};

interface LaserCoverage {
  readonly endpoints: LaserEndpoints;
  readonly cells: readonly Point[];
  readonly boundaryCells: readonly Point[];
}

export const laserCoverage = (
  map: LaserMap,
  { mode, angle }: LaserShapeOptions,
  points: LaserEndpoints,
): LaserCoverage => {
  const layout = layoutFor(map);
  if (mode === 'ruler') {
    const first = laserCellAt(layout, map, points[0]);
    const last = laserCellAt(layout, map, points[1]);
    // Keep ties stable when measuring between the same cells in the opposite direction.
    const forward = first.x < last.x || (first.x === last.x && first.y <= last.y);
    const route = forward ? line(map.grid, first, last) : line(map.grid, last, first);
    // On hex maps, a shortest route can graze the other side of a staggered map edge.
    return {
      endpoints: [layout.center(LASER_MAP_VIEW, first), layout.center(LASER_MAP_VIEW, last)],
      cells: route.map((cell) => clampLaserCell(map, cell)),
      boundaryCells: [],
    };
  }

  // Recover exact grid anchors after the wire codec rounds map coordinates.
  const start = snapLaserAnchor(layout, map, points[0]).point;
  const end = snapLaserAnchor(layout, map, points[1]).point;
  const endpoints = [start, end] as const;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const radius = Math.hypot(dx, dy);
  if (radius <= EPSILON) return { endpoints, cells: [], boundaryCells: [] };

  const normals = mode === 'cone' ? coneNormals({ x: dx / radius, y: dy / radius }, angle) : [];
  const planeMargin = (offset: Point): number =>
    normals.reduce((margin, normal) => Math.min(margin, dot(offset, normal)), Infinity);
  const offsetFromStart = (point: Point): Point => ({ x: point.x - start.x, y: point.y - start.y });
  const bounds = { cellSize: 1, x: radius - start.x, y: radius - start.y };
  const range = layout.visibleRange(map, bounds, 2 * radius, 2 * radius);
  const cells: Point[] = [];
  const boundaryCells: Point[] = [];
  for (let y = range.y0; y <= range.y1; y++) {
    for (let x = range.x0; x <= range.x1; x++) {
      const cell = { x, y };
      const center = offsetFromStart(layout.center(LASER_MAP_VIEW, cell));
      const length = Math.hypot(center.x, center.y);
      const margin = planeMargin(center);
      if (length > radius + CELL_RADIUS_BOUND || margin < -CELL_RADIUS_BOUND) continue;
      if (length <= radius + EPSILON && margin >= -EPSILON) cells.push(cell);
      if (length + CELL_RADIUS_BOUND <= radius && margin >= CELL_RADIUS_BOUND) continue;

      const corners = layout.corners(LASER_MAP_VIEW, cell).map(offsetFromStart);
      if (
        corners.every((p) => Math.hypot(p.x, p.y) <= radius + EPSILON && planeMargin(p) >= -EPSILON)
      ) {
        continue;
      }
      const clipped = normals.reduce<readonly Point[]>(clipToPlane, corners);
      if (overlapsDisk(clipped, radius)) boundaryCells.push(cell);
    }
  }
  return { endpoints, cells, boundaryCells };
};
