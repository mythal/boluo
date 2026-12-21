import { clamp } from '@boluo/utils/number';
import { boxGlyph } from '../boxDrawing';
import { hexWallGlyph } from '../hexWall';
import { type Cell, type CellKey, type GridMap, type Layer, type Point, cellKey } from '../model';
import { traceCells } from './canvas';
import { type Layout, type Pixel } from './layout';
import { type View } from './state';

/**
 * While the layers are set apart, those above the focused one float over the map, one level
 * higher for each layer, and those below it sink likewise. The tiles leave this much room
 * around the map.
 */
export const MAX_LAYER_LIFT = 72;

const MIN_LEVEL_HEIGHT = 3;

/**
 * Of the layers on one side of the focused one. High enough for the leaders to show, unless
 * that many layers would float off too far.
 */
export const levelHeight = (cellSize: number, layerCount: number): number =>
  Math.max(MIN_LEVEL_HEIGHT, Math.min(cellSize * 0.18, MAX_LAYER_LIFT / Math.max(1, layerCount)));

/** How many layers are set apart on either side of the focused one. */
export const levelsAround = (layerCount: number, focusIndex: number) => ({
  upper: layerCount - 1 - focusIndex,
  lower: focusIndex,
});

/** Up and a little to the left, so the columns of a square grid stay apart. */
const LIFT_DIRECTION: Pixel = { x: -0.5, y: -1 };

export const liftOf = (height: number): Pixel => ({
  x: LIFT_DIRECTION.x * height,
  y: LIFT_DIRECTION.y * height,
});

const cross = (a: Pixel, b: Pixel) => a.x * b.y - a.y * b.x;

/** One step of the layers apart or back. At 0 every layer is in place. */
export const nextRaisedLevel = (current: number, goal: number): number => {
  if (goal === 0) return Math.max(0, current - 1);
  // Fewer layers on a side after a change of focus. They are regrouped, with no fall to show.
  return current < goal ? current + 1 : goal;
};

const isWall = ({ text }: Cell, grid: GridMap['grid']) =>
  boxGlyph(text) != null || hexWallGlyph(grid, text) != null;

// Tokens side by side stay apart, while a stretch of fog or wall is one floor.
const looksAlike = (a: Cell, b: Cell, kind: Layer['kind'], grid: GridMap['grid']): boolean => {
  // The pieces of a wall differ in shape, and still make one wall.
  if (isWall(a, grid) && isWall(b, grid)) return true;
  if (a.bg == null && kind !== 'mask') return false;
  return a.bg === b.bg && a.text === b.text && a.badge === b.badge;
};

/** Whether two cells of a layer float as one piece: its floor. */
export const sharesFloor = (layer: Layer, grid: GridMap['grid'], a: Point, b: Point): boolean => {
  const cell = layer.cells[cellKey(a.x, a.y)];
  const other = layer.cells[cellKey(b.x, b.y)];
  return cell != null && other != null && looksAlike(cell, other, layer.kind, grid);
};

/** How much of each edge the mark at a corner of a single cell covers. */
const CORNER_MARK = 0.2;
/** In cells. */
const EXTRA_LEADER_SPACING = 3;
const FLOOR_LINE = 'rgba(30, 41, 59, 0.6)';

/** A mark toward the center of the cell, on the leader of a corner at a height. */
const traceTick = (path: Path2D, corner: Pixel, center: Pixel, height: number, length: number) => {
  const at = liftOf(height);
  const inward = length / Math.hypot(center.x - corner.x, center.y - corner.y);
  path.moveTo(corner.x + at.x, corner.y + at.y);
  path.lineTo(
    corner.x + at.x + (center.x - corner.x) * inward,
    corner.y + at.y + (center.y - corner.y) * inward,
  );
};

const tickLength = (view: View) => clamp(view.cellSize * 0.08, 2, 6);

/** More leaders hold up a wide floor, along the edges that face the viewer. */
const holdsExtraLeader = (point: Point, center: Pixel, from: Pixel, to: Pixel): boolean => {
  const outward = { x: (from.x + to.x) / 2 - center.x, y: (from.y + to.y) / 2 - center.y };
  const facesViewer = outward.x * LIFT_DIRECTION.x + outward.y * LIFT_DIRECTION.y < -0.01;
  return facesViewer && (point.x + 2 * point.y) % EXTRA_LEADER_SPACING === 0;
};

/**
 * Whether a leader ties the corner at the start of an outer edge to the map. As on a drawing
 * of a solid, the corners on the silhouette are tied, which only takes the edges of the cell
 * to tell, and so does not change with cells further off.
 */
const hasLeader = (
  point: Point,
  center: Pixel,
  corners: readonly Pixel[],
  isOuter: readonly boolean[],
  index: number,
): boolean => {
  const corner = corners[index]!;
  const next = corners[(index + 1) % corners.length]!;
  const before = (index + corners.length - 1) % corners.length;
  const previous = corners[before]!;
  const isOnSilhouette =
    isOuter[before] &&
    cross({ x: next.x - corner.x, y: next.y - corner.y }, LIFT_DIRECTION) *
      cross({ x: previous.x - corner.x, y: previous.y - corner.y }, LIFT_DIRECTION) >
      0;
  // A cell on its own is held up well enough by its silhouette.
  return (
    isOnSilhouette || (isOuter.includes(false) && holdsExtraLeader(point, center, corner, next))
  );
};

interface LiftScene {
  readonly layout: Layout;
  readonly view: View;
  readonly grid: GridMap['grid'];
  readonly gmMode: boolean;
}

/**
 * Ties the floating layers to the map. A floor of several cells is outlined, and a single
 * cell gets the corners at its leaders marked. Where a leader passes a layer in which the
 * cell is empty, it gets a tick, so the height of a floor can be counted in layers.
 *
 * `upperLayers` are those above the focused one, from the bottom. `raised` is how many
 * levels they have risen: every layer floats at its own level or at `raised`, if lower.
 * `step` is the height of a level, the same as the cells of the layers are drawn with.
 */
export const drawFloors = (
  ctx: CanvasRenderingContext2D,
  { layout, view, grid, gmMode }: LiftScene,
  upperLayers: readonly Layer[],
  raised: number,
  step: number,
  cells: Iterable<Point>,
): void => {
  if (upperLayers.length === 0 || raised <= 0) return;
  const tick = tickLength(view);
  const path = new Path2D();
  for (const point of cells) {
    const key = cellKey(point.x, point.y);
    const levels: number[] = [];
    for (let level = upperLayers.length; level >= 1; level--) {
      const layer = upperLayers[level - 1]!;
      if (layer.cells[key] == null) continue;
      levels.push(level);
      // Players must not learn what a mask covers.
      if (!gmMode && layer.kind === 'mask') break;
    }
    if (levels.length === 0) continue;
    const center = layout.center(view, point);
    const corners = layout.corners(view, point);
    const neighbors = layout.edgeNeighbors(point);
    for (const level of levels) {
      const layer = upperLayers[level - 1]!;
      const isOuter = neighbors.map((neighbor) => !sharesFloor(layer, grid, point, neighbor));
      const isSingleCell = !isOuter.includes(false);
      const height = Math.min(level, raised);
      const lift = liftOf(height * step);
      corners.forEach(({ x, y }, index) => {
        // The edge of an index starts at its corner.
        if (!isOuter[index]) return;
        if (!isSingleCell) {
          const next = corners[(index + 1) % corners.length]!;
          path.moveTo(x + lift.x, y + lift.y);
          path.lineTo(next.x + lift.x, next.y + lift.y);
        }
        if (!hasLeader(point, center, corners, isOuter, index)) return;
        path.moveTo(x, y);
        path.lineTo(x + lift.x, y + lift.y);
        if (isSingleCell) {
          for (const turn of [1, corners.length - 1]) {
            const toward = corners[(index + turn) % corners.length]!;
            path.moveTo(x + lift.x, y + lift.y);
            path.lineTo(
              x + lift.x + (toward.x - x) * CORNER_MARK,
              y + lift.y + (toward.y - y) * CORNER_MARK,
            );
          }
        }
        for (let passed = 1; passed < height; passed++) {
          if (!levels.includes(passed)) traceTick(path, { x, y }, center, passed * step, tick);
        }
      });
    }
  }
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = FLOOR_LINE;
  ctx.stroke(path);
  ctx.restore();
};

const FOCUS_LINE = '#2563eb';

const strokeFocusLine = (ctx: CanvasRenderingContext2D, path: Path2D) => {
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.75;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.stroke(path);
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = FOCUS_LINE;
  ctx.stroke(path);
};

/**
 * Outlines where the focused layer has content, which tells it from the layers below.
 * Heavier and in another color than the floors of the upper layers.
 *
 * The outline hangs over the layers below, which have sunk by `step` for each layer, `sunk`
 * levels at most. Its leaders drop that far, with a tick at every layer in which the cell is
 * empty. `lowerLayers` are those below the focused one, from the bottom.
 */
export const drawFocus = (
  ctx: CanvasRenderingContext2D,
  { layout, view, gmMode }: Pick<LiftScene, 'layout' | 'view' | 'gmMode'>,
  lowerLayers: readonly Layer[],
  sunk: number,
  step: number,
  cells: Iterable<Point>,
  occupied: (cell: Point) => boolean,
): void => {
  const depth = Math.min(lowerLayers.length, sunk);
  const drop = liftOf(-depth * step);
  const tick = tickLength(view);
  const emptyLevelsBelow = (key: CellKey) => {
    const levels: number[] = [];
    for (let below = 1; below < depth; below++) {
      const layer = lowerLayers[lowerLayers.length - below]!;
      if (layer.cells[key] == null) levels.push(below);
      // Players must not learn what a mask covers.
      else if (!gmMode && layer.kind === 'mask') break;
    }
    return levels;
  };
  const outline = new Path2D();
  const leaders = new Path2D();
  const inside: Point[] = [];
  for (const point of cells) {
    if (!occupied(point)) continue;
    inside.push(point);
    const isOuter = layout.edgeNeighbors(point).map((neighbor) => !occupied(neighbor));
    if (!isOuter.includes(true)) continue;
    const center = layout.center(view, point);
    const corners = layout.corners(view, point);
    let ticks: number[] | undefined;
    corners.forEach((corner, index) => {
      // The edge of an index starts at its corner.
      if (!isOuter[index]) return;
      const next = corners[(index + 1) % corners.length]!;
      outline.moveTo(corner.x, corner.y);
      outline.lineTo(next.x, next.y);
      if (depth <= 0 || !hasLeader(point, center, corners, isOuter, index)) return;
      leaders.moveTo(corner.x, corner.y);
      leaders.lineTo(corner.x + drop.x, corner.y + drop.y);
      ticks ??= emptyLevelsBelow(cellKey(point.x, point.y));
      for (const below of ticks) traceTick(leaders, corner, center, -below * step, tick);
    });
  }
  if (inside.length === 0) return;
  ctx.save();
  strokeFocusLine(ctx, leaders);
  strokeFocusLine(ctx, outline);
  // A band along the inner side of the line shows which side the content is on.
  ctx.beginPath();
  traceCells(ctx, layout, view, inside);
  ctx.clip();
  // The clip leaves the inner half. Nearly as wide on small cells as on large ones.
  ctx.lineWidth = clamp(6 + view.cellSize * 0.08, 8, 16);
  // Light under the color, so that the band also shows on a dark background.
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#fff';
  ctx.stroke(outline);
  ctx.globalAlpha = 0.3;
  ctx.strokeStyle = FOCUS_LINE;
  ctx.stroke(outline);
  ctx.restore();
};
