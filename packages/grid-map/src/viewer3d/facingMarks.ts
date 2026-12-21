import * as T from 'three';
import { type FacingStroke, computeFacingBands } from '../editor/facingBands';
import type { Pixel } from '../editor/layout';
import type { Facing } from '../facing';
import type { Board, CellShape } from './projection';

export interface FacingMark {
  readonly tile: CellShape;
  readonly facing: Facing;
  readonly color: string;
  readonly y: number;
}

/** The cell size at which the 2D map draws strokes as wide, relative to the cell, as these. */
const REFERENCE_CELL_PIXELS = 36;
const CORNERS_ORIGIN: Pixel = { x: 0, y: 0 };

const cross = (a: Pixel, b: Pixel, c: Pixel) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

const leftNormal = (a: Pixel, b: Pixel): Pixel => {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
};

const offset = (point: Pixel, direction: Pixel, distance: number): Pixel => ({
  x: point.x + direction.x * distance,
  y: point.y + direction.y * distance,
});

function miteredQuads({ points, width }: FacingStroke): Pixel[][] {
  const half = width / 2;
  const normals = points.slice(1).map((point, i) => leftNormal(points[i]!, point));
  const sides = points.map((point, i) => {
    const before = normals[i - 1] ?? normals[i]!;
    const after = normals[i] ?? before;
    const sum = { x: before.x + after.x, y: before.y + after.y };
    const length = Math.hypot(sum.x, sum.y) || 1;
    const miter = { x: sum.x / length, y: sum.y / length };
    const reach = half / Math.max(0.25, miter.x * before.x + miter.y * before.y);
    return [offset(point, miter, reach), offset(point, miter, -reach)] as const;
  });
  return sides.slice(1).map((end, i) => {
    const start = sides[i]!;
    return [start[0], end[0], end[1], start[1]];
  });
}

/** Sutherland–Hodgman */
function clipToConvexCell(
  polygon: readonly Pixel[],
  corners: readonly Pixel[],
  center: Pixel,
): Pixel[] {
  let clipped = [...polygon];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length]!;
    const inside = Math.sign(cross(a, b, center));
    const input = clipped;
    clipped = [];
    input.forEach((point, j) => {
      const previous = input[(j + input.length - 1) % input.length]!;
      const pointSide = cross(a, b, point) * inside;
      const previousSide = cross(a, b, previous) * inside;
      if (pointSide >= 0 !== previousSide >= 0) {
        const t = previousSide / (previousSide - pointSide);
        clipped.push({
          x: previous.x + (point.x - previous.x) * t,
          y: previous.y + (point.y - previous.y) * t,
        });
      }
      if (pointSide >= 0) clipped.push(point);
    });
  });
  return clipped;
}

export function facingMarkBatch(grid: Board['grid'], marks: readonly FacingMark[]) {
  const positions: number[] = [];
  const colors: number[] = [];
  const rgb = new T.Color();
  for (const { tile, facing, color, y } of marks) {
    const bands = computeFacingBands(
      grid,
      facing,
      tile.corners,
      CORNERS_ORIGIN,
      REFERENCE_CELL_PIXELS,
      1 / REFERENCE_CELL_PIXELS,
    );
    if (!bands) continue;
    rgb.set(color);
    for (const stroke of [bands.edge, ...bands.bands]) {
      for (const quad of miteredQuads(stroke)) {
        const shape = clipToConvexCell(quad, tile.corners, CORNERS_ORIGIN);
        for (let i = 1; i < shape.length - 1; i++) {
          for (const { x, y: z } of [shape[0]!, shape[i]!, shape[i + 1]!]) {
            positions.push(tile.center.x + x, y, tile.center.y + z);
            colors.push(rgb.r, rgb.g, rgb.b, stroke.alpha);
          }
        }
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  return new T.Mesh(geometry, material);
}
