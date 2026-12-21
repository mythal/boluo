import { clamp } from '@boluo/utils/number';
import { boxGlyph } from '../boxDrawing';
import { hexWallGlyph } from '../hexWall';
import {
  type Cell,
  type CellKey,
  type GridMap,
  type Layer,
  type Point,
  cellKey,
  parseCellKey,
} from '../model';
import { forEachOuterEdge, traceCells } from './canvas';
import { type Layout, type Pixel } from './layout';
import { type View } from './state';

/**
 * While the layers are set apart, those above the focused one float over the map, one level
 * higher for each layer. The tiles leave this much room around the map.
 */
export const MAX_LAYER_LIFT = 72;

const MIN_LEVEL_HEIGHT = 3;

/** High enough for the leaders to show, unless that many layers would float off too far. */
export const levelHeight = (cellSize: number, upperLayerCount: number): number =>
  Math.max(
    MIN_LEVEL_HEIGHT,
    Math.min(cellSize * 0.18, MAX_LAYER_LIFT / Math.max(1, upperLayerCount)),
  );

/** Up and a little to the left, so the columns of a square grid stay apart. */
const LIFT_DIRECTION: Pixel = { x: -0.5, y: -1 };

export const liftOf = (height: number): Pixel => ({
  x: LIFT_DIRECTION.x * height,
  y: LIFT_DIRECTION.y * height,
});

/**
 * One step of the rise or the fall. `null` is every layer in place, which differs from 0
 * levels risen: then the lower layers are already set apart.
 */
export const nextRaisedLevel = (current: number | null, goal: number | null): number | null => {
  if (goal == null) return current != null && current > 1 ? current - 1 : null;
  if (current == null) return Math.min(1, goal);
  // Fewer layers above after a change of focus. They are regrouped, with no fall to show.
  return current < goal ? current + 1 : goal;
};

/** Neighboring cells of a layer that look alike. They float as one piece. */
interface Floor {
  size: number;
  /**
   * The outermost corners on either side of the direction of the lift. As on a drawing of a
   * solid, only they are tied to the map.
   */
  readonly outermost: { readonly cell: CellKey; readonly corner: number }[];
}

/** The floor of every cell of a layer. */
type Floors = ReadonlyMap<CellKey, Floor>;

const isWall = ({ text }: Cell, grid: GridMap['grid']) =>
  boxGlyph(text) != null || hexWallGlyph(grid, text) != null;

// Tokens side by side stay apart, while a stretch of fog or wall is one floor.
const looksAlike = (a: Cell, b: Cell, kind: Layer['kind'], grid: GridMap['grid']): boolean => {
  // The pieces of a wall differ in shape, and still make one wall.
  if (isWall(a, grid) && isWall(b, grid)) return true;
  if (a.bg == null && kind !== 'mask') return false;
  return a.bg === b.bg && a.text === b.text && a.badge === b.badge;
};

const UNIT_VIEW: View = { x: 0, y: 0, cellSize: 1 };

const findFloors = ({ cells, kind }: Layer, layout: Layout, grid: GridMap['grid']): Floors => {
  const parent = new Map<CellKey, CellKey>();
  const rootOf = (key: CellKey): CellKey => {
    let root = key;
    for (let next = parent.get(root); next != null && next !== root; next = parent.get(root)) {
      root = next;
    }
    parent.set(key, root);
    return root;
  };
  // A preview inherits the cells it leaves alone, and shadows those it erases.
  const keys: CellKey[] = [];
  for (const key in cells) if (cells[key] != null) keys.push(key);
  /** For every cell, the edges across which its floor goes on, as bits. */
  const joinedEdges = new Map<CellKey, number>();
  for (const key of keys) {
    let joined = 0;
    layout.edgeNeighbors(parseCellKey(key)).forEach(({ x, y }, edge) => {
      const neighbor = cellKey(x, y);
      const other = cells[neighbor];
      if (other == null || !looksAlike(cells[key]!, other, kind, grid)) return;
      joined |= 1 << edge;
      parent.set(rootOf(key), rootOf(neighbor));
    });
    joinedEdges.set(key, joined);
  }
  const floors = new Map<CellKey, Floor & { low: number; high: number }>();
  const floorOf = new Map<CellKey, Floor>();
  for (const key of keys) {
    const root = rootOf(key);
    let floor = floors.get(root);
    if (floor == null) {
      floor = { size: 0, outermost: [], low: Infinity, high: -Infinity };
      floors.set(root, floor);
    }
    floor.size++;
    floorOf.set(key, floor);
    const joined = joinedEdges.get(key)!;
    const corners = layout.corners(UNIT_VIEW, parseCellKey(key));
    corners.forEach(({ x, y }, corner) => {
      // Only a corner of an outer edge can be outermost.
      const before = (corner + corners.length - 1) % corners.length;
      if ((joined & (1 << corner)) !== 0 && (joined & (1 << before)) !== 0) return;
      // The distance across the direction of the lift.
      const side = LIFT_DIRECTION.x * y - LIFT_DIRECTION.y * x;
      if (side < floor.low) {
        floor.low = side;
        floor.outermost[0] = { cell: key, corner };
      }
      if (side > floor.high) {
        floor.high = side;
        floor.outermost[1] = { cell: key, corner };
      }
    });
  }
  return floorOf;
};

interface CachedFloors {
  readonly floors: Floors;
  readonly kind: Layer['kind'];
  readonly layout: Layout;
  readonly grid: GridMap['grid'];
}

const floorCache = new WeakMap<Layer['cells'], CachedFloors>();

/** Covers the whole layer, so that a floor is the same in every tile it crosses. */
export const floorsOf = (layer: Layer, layout: Layout, grid: GridMap['grid']): Floors => {
  let cached = floorCache.get(layer.cells);
  if (cached?.kind !== layer.kind || cached.layout !== layout || cached.grid !== grid) {
    cached = { floors: findFloors(layer, layout, grid), kind: layer.kind, layout, grid };
    floorCache.set(layer.cells, cached);
  }
  return cached.floors;
};

/** How much of each edge the mark at a corner of a single cell covers. */
const CORNER_MARK = 0.2;
/** In cells. */
const EXTRA_LEADER_SPACING = 3;
const FLOOR_LINE = 'rgba(30, 41, 59, 0.6)';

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
  const floors = upperLayers.map((layer) => floorsOf(layer, layout, grid));
  const tick = clamp(view.cellSize * 0.08, 2, 6);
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
      const floorOf = floors[level - 1]!;
      const floor = floorOf.get(key)!;
      const height = Math.min(level, raised);
      const lift = liftOf(height * step);
      const leader = (cornerIndex: number) => {
        const { x, y } = corners[cornerIndex]!;
        path.moveTo(x, y);
        path.lineTo(x + lift.x, y + lift.y);
        if (floor.size === 1) {
          for (const turn of [1, corners.length - 1]) {
            const toward = corners[(cornerIndex + turn) % corners.length]!;
            path.moveTo(x + lift.x, y + lift.y);
            path.lineTo(
              x + lift.x + (toward.x - x) * CORNER_MARK,
              y + lift.y + (toward.y - y) * CORNER_MARK,
            );
          }
        }
        const inward = tick / Math.hypot(center.x - x, center.y - y);
        for (let passed = 1; passed < height; passed++) {
          if (levels.includes(passed)) continue;
          const at = liftOf(passed * step);
          path.moveTo(x + at.x, y + at.y);
          path.lineTo(x + at.x + (center.x - x) * inward, y + at.y + (center.y - y) * inward);
        }
      };
      if (floor.size > 1) {
        forEachOuterEdge(
          corners,
          neighbors,
          (neighbor) => floorOf.get(cellKey(neighbor.x, neighbor.y)) === floor,
          (from, to, edge) => {
            path.moveTo(from.x + lift.x, from.y + lift.y);
            path.lineTo(to.x + lift.x, to.y + lift.y);
            // More leaders hold up a wide floor, along the edges that face the viewer.
            const outward = {
              x: (from.x + to.x) / 2 - center.x,
              y: (from.y + to.y) / 2 - center.y,
            };
            const facesViewer = outward.x * LIFT_DIRECTION.x + outward.y * LIFT_DIRECTION.y < -0.01;
            if (facesViewer && (point.x + 2 * point.y) % EXTRA_LEADER_SPACING === 0) leader(edge);
          },
        );
      }
      for (const { cell, corner } of floor.outermost) if (cell === key) leader(corner);
    }
  }
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = FLOOR_LINE;
  ctx.stroke(path);
  ctx.restore();
};

const FOCUS_LINE = '#2563eb';

/**
 * Outlines where the focused layer has content, which tells it from the layers below.
 * Heavier and in another color than the floors of the upper layers.
 */
export const drawFocusOutline = (
  ctx: CanvasRenderingContext2D,
  { layout, view }: Pick<LiftScene, 'layout' | 'view'>,
  cells: Iterable<Point>,
  occupied: (cell: Point) => boolean,
): void => {
  const outline = new Path2D();
  const inside: Point[] = [];
  for (const point of cells) {
    if (!occupied(point)) continue;
    inside.push(point);
    forEachOuterEdge(
      layout.corners(view, point),
      layout.edgeNeighbors(point),
      occupied,
      (from, to) => {
        outline.moveTo(from.x, from.y);
        outline.lineTo(to.x, to.y);
      },
    );
  }
  if (inside.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.75;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.stroke(outline);
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = FOCUS_LINE;
  ctx.stroke(outline);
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
