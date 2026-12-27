import { type Point, cellKey } from '../model';
import { selectionOutlinePath, strokeWithHalo, traceCells } from './canvas';
import { type Layout, type Pixel } from './layout';
import { type View } from './state';

export interface CellCursor {
  readonly pointedCell: Point | null;
  readonly cells: readonly Point[];
  readonly pressed: boolean;
  readonly hasNoEffect: boolean;
  readonly offsetToLowestLayer: Pixel | null;
}

const LINE = '#111827';
const CORNER_MARK_EDGE_FRACTION = 0.3;
const CORNER_LINE_WIDTH = 2;
const NO_EFFECT_ALPHA = 0.45;
const BEYOND_ANY_CANVAS = 100_000;

export const silhouetteCorners = (
  corners: readonly Pixel[],
  direction: Pixel,
): readonly [Pixel, Pixel] | null => {
  const [first] = corners;
  if (first == null) return null;
  const sideOf = ({ x, y }: Pixel) => x * direction.y - y * direction.x;
  let left = first;
  let right = first;
  for (const corner of corners) {
    if (sideOf(corner) < sideOf(left)) left = corner;
    if (sideOf(corner) > sideOf(right)) right = corner;
  }
  return [left, right];
};

const insetRegularPolygon = (
  corners: readonly Pixel[],
  center: Pixel,
  distance: number,
): Pixel[] => {
  const [a, b] = corners;
  const inradius = Math.hypot((a!.x + b!.x) / 2 - center.x, (a!.y + b!.y) / 2 - center.y);
  const scale = Math.max(0, 1 - distance / inradius);
  return corners.map(({ x, y }) => ({
    x: center.x + (x - center.x) * scale,
    y: center.y + (y - center.y) * scale,
  }));
};

type CornerMark = readonly [onEdgeBefore: Pixel, corner: Pixel, onEdgeAfter: Pixel];

export const protrudingCornerMarks = (
  layout: Layout,
  view: View,
  cells: readonly Point[],
  inset: number,
): readonly CornerMark[] => {
  const keys = new Set(cells.map(({ x, y }) => cellKey(x, y)));
  const along = (from: Pixel, to: Pixel): Pixel => ({
    x: from.x + (to.x - from.x) * CORNER_MARK_EDGE_FRACTION,
    y: from.y + (to.y - from.y) * CORNER_MARK_EDGE_FRACTION,
  });
  return cells.flatMap((cell) => {
    const corners = insetRegularPolygon(
      layout.corners(view, cell),
      layout.center(view, cell),
      inset,
    );
    const isOuter = layout.edgeNeighbors(cell).map(({ x, y }) => !keys.has(cellKey(x, y)));
    return corners.flatMap((corner, index) => {
      const edgeAfter = index;
      const edgeBefore = (index + corners.length - 1) % corners.length;
      if (!isOuter[edgeBefore] || !isOuter[edgeAfter]) return [];
      const next = corners[(index + 1) % corners.length]!;
      return [[along(corner, corners[edgeBefore]!), corner, along(corner, next)] as const];
    });
  });
};

const drawMarksOnLowestLayer = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: View,
  cells: readonly Point[],
  offset: Pixel,
) => {
  const leaders = new Path2D();
  const corners = cells.flatMap((cell) => layout.corners(view, cell));
  for (const { x, y } of silhouetteCorners(corners, offset) ?? []) {
    leaders.moveTo(x, y);
    leaders.lineTo(x + offset.x, y + offset.y);
  }
  const strokeMarks = (color: string, inset: number) => {
    const marks = new Path2D();
    for (const [from, corner, to] of protrudingCornerMarks(layout, view, cells, inset)) {
      marks.moveTo(from.x + offset.x, from.y + offset.y);
      marks.lineTo(corner.x + offset.x, corner.y + offset.y);
      marks.lineTo(to.x + offset.x, to.y + offset.y);
    }
    ctx.strokeStyle = color;
    ctx.stroke(marks);
  };
  ctx.save();
  const outsideCells = new Path2D();
  outsideCells.rect(
    -BEYOND_ANY_CANVAS,
    -BEYOND_ANY_CANVAS,
    BEYOND_ANY_CANVAS * 2,
    BEYOND_ANY_CANVAS * 2,
  );
  traceCells(outsideCells, layout, view, cells);
  ctx.clip(outsideCells, 'evenodd');
  ctx.globalAlpha = 0.85;
  strokeWithHalo(ctx, leaders, LINE, 1);
  // Side by side, so that one of them stands out on any ground.
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.lineWidth = CORNER_LINE_WIDTH;
  strokeMarks(LINE, CORNER_LINE_WIDTH / 2);
  strokeMarks('#ffffff', CORNER_LINE_WIDTH * 1.5);
  ctx.restore();
};

export const drawCellCursor = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: View,
  { pointedCell, cells, pressed, hasNoEffect, offsetToLowestLayer }: CellCursor,
) => {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (offsetToLowestLayer != null)
    drawMarksOnLowestLayer(ctx, layout, view, cells, offsetToLowestLayer);
  if (pointedCell != null && cells.length > 1) {
    const center = new Path2D();
    traceCells(center, layout, view, [pointedCell]);
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.5;
    ctx.stroke(center);
  }
  const footprint = new Set(cells.map(({ x, y }) => cellKey(x, y)));
  ctx.globalAlpha = hasNoEffect ? NO_EFFECT_ALPHA : 1;
  const outline = selectionOutlinePath(layout, view, footprint, cells);
  strokeWithHalo(ctx, outline, LINE, pressed ? 2.5 : 1.25);
  ctx.restore();
};
