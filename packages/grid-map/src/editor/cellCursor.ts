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
const GROUND_FILL = 'rgba(255, 255, 255, 0.4)';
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

export const drawCellCursor = (
  ctx: CanvasRenderingContext2D,
  layout: Layout,
  view: View,
  { pointedCell, cells, pressed, hasNoEffect, offsetToLowestLayer }: CellCursor,
) => {
  const footprint = new Set(cells.map(({ x, y }) => cellKey(x, y)));
  const outline = selectionOutlinePath(layout, view, footprint, cells);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (offsetToLowestLayer != null) {
    const { x: dx, y: dy } = offsetToLowestLayer;
    const cellCorners = cells.map((cell) => layout.corners(view, cell));
    const footprintPath = new Path2D();
    traceCells(footprintPath, layout, view, cells);
    const leaders = new Path2D();
    for (const { x, y } of silhouetteCorners(cellCorners.flat(), offsetToLowestLayer) ?? []) {
      leaders.moveTo(x, y);
      leaders.lineTo(x + dx, y + dy);
    }
    ctx.save();
    // A large brush overlaps its own ground, and must not brighten the layer it acts on.
    const outsideCells = new Path2D();
    outsideCells.rect(
      -BEYOND_ANY_CANVAS,
      -BEYOND_ANY_CANVAS,
      BEYOND_ANY_CANVAS * 2,
      BEYOND_ANY_CANVAS * 2,
    );
    outsideCells.addPath(footprintPath);
    ctx.clip(outsideCells, 'evenodd');
    ctx.fillStyle = GROUND_FILL;
    ctx.translate(dx, dy);
    ctx.fill(footprintPath);
    ctx.translate(-dx, -dy);
    ctx.globalAlpha = 0.7;
    strokeWithHalo(ctx, leaders, LINE, 1);
    ctx.restore();
  }

  if (pointedCell != null && cells.length > 1) {
    const center = new Path2D();
    traceCells(center, layout, view, [pointedCell]);
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.5;
    ctx.stroke(center);
  }
  ctx.globalAlpha = hasNoEffect ? NO_EFFECT_ALPHA : 1;
  strokeWithHalo(ctx, outline, LINE, pressed ? 2.5 : 1.25);
  ctx.restore();
};
