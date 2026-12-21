import { clamp } from '@boluo/utils/number';
import { type Facing, type FacingVector, facingVector } from '../facing';
import { type GridKind } from '../geometry';
import { type Pixel } from './layout';

export interface FacingStroke {
  readonly points: readonly Pixel[];
  readonly width: number;
  readonly alpha: number;
  readonly cap: 'butt' | 'round';
  readonly join: 'miter' | 'round';
}

export interface FacingBands {
  readonly edge: FacingStroke;
  readonly bands: readonly FacingStroke[];
}

interface BandSpec {
  readonly alpha: number;
  readonly edgeTrimRatio: number;
  readonly cornerArmRatio: number;
}

const BAND_SPECS: readonly BandSpec[] = [
  { alpha: 0.42, edgeTrimRatio: 0.11, cornerArmRatio: 0.34 },
  { alpha: 0.24, edgeTrimRatio: 0.22, cornerArmRatio: 0.24 },
  { alpha: 0.12, edgeTrimRatio: 0.33, cornerArmRatio: 0.15 },
];

const OUTER_EDGE_ALPHA = 0.9;
const OUTER_CORNER_ARM_RATIO = 0.44;

const lerp = (a: Pixel, b: Pixel, t: number): Pixel => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});

const isDiagonal = (facing: Facing): boolean =>
  facing === 'NE' || facing === 'SE' || facing === 'SW' || facing === 'NW';

type FacingSide =
  | {
      readonly kind: 'edge';
      readonly a: Pixel;
      readonly b: Pixel;
      readonly inward: Pixel;
    }
  | {
      readonly kind: 'corner';
      readonly prev: Pixel;
      readonly corner: Pixel;
      readonly next: Pixel;
      readonly inward: Pixel;
    };

const unitFrom = (from: Pixel, to: Pixel): Pixel => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
};

const facingSide = (
  grid: GridKind,
  facing: Facing,
  vector: FacingVector,
  corners: readonly Pixel[],
  center: Pixel,
): FacingSide => {
  const count = corners.length;
  const indexFacingMost = (points: readonly Pixel[]): number => {
    let best = 0;
    let bestDot = -Infinity;
    points.forEach((point, i) => {
      const toward = unitFrom(center, point);
      const dot = toward.x * vector.ux + toward.y * vector.uy;
      if (dot > bestDot) {
        bestDot = dot;
        best = i;
      }
    });
    return best;
  };

  if (grid === 'square' && isDiagonal(facing)) {
    const i = indexFacingMost(corners);
    const corner = corners[i]!;
    return {
      kind: 'corner',
      prev: corners[(i + count - 1) % count]!,
      corner,
      next: corners[(i + 1) % count]!,
      inward: unitFrom(corner, center),
    };
  }

  const midpoints = corners.map((corner, i) => lerp(corner, corners[(i + 1) % count]!, 0.5));
  const i = indexFacingMost(midpoints);
  return {
    kind: 'edge',
    a: corners[i]!,
    b: corners[(i + 1) % count]!,
    inward: unitFrom(midpoints[i]!, center),
  };
};

const bandPoints = (
  side: FacingSide,
  offset: number,
  cellSpan: number,
  spec: BandSpec,
): readonly Pixel[] => {
  if (side.kind === 'edge') {
    const a = lerp(side.a, side.b, spec.edgeTrimRatio);
    const b = lerp(side.a, side.b, 1 - spec.edgeTrimRatio);
    return [
      { x: a.x + side.inward.x * offset, y: a.y + side.inward.y * offset },
      { x: b.x + side.inward.x * offset, y: b.y + side.inward.y * offset },
    ];
  }
  const shift = offset * Math.SQRT2;
  const vertex = {
    x: side.corner.x + side.inward.x * shift,
    y: side.corner.y + side.inward.y * shift,
  };
  const armLength = cellSpan * spec.cornerArmRatio;
  const prevDir = unitFrom(side.corner, side.prev);
  const nextDir = unitFrom(side.corner, side.next);
  return [
    { x: vertex.x + prevDir.x * armLength, y: vertex.y + prevDir.y * armLength },
    vertex,
    { x: vertex.x + nextDir.x * armLength, y: vertex.y + nextDir.y * armLength },
  ];
};

export const computeFacingBands = (
  grid: GridKind,
  facing: Facing,
  corners: readonly Pixel[],
  center: Pixel,
  cellSizePx: number,
  unitsPerPx = 1,
): FacingBands | null => {
  const vector = facingVector(grid, facing);
  if (vector == null) return null;
  const side = facingSide(grid, facing, vector, corners, center);

  const cellSpan = cellSizePx * unitsPerPx;
  const edgeWidth = clamp(cellSizePx * 0.032, 0.9, 1.75) * unitsPerPx;
  const bandWidth = clamp(cellSizePx * 0.044, 1.0, 2.8) * unitsPerPx;
  const gapWidth = clamp(cellSizePx * 0.032, 0.8, 2.1) * unitsPerPx;

  const edge: FacingStroke =
    side.kind === 'edge'
      ? {
          points: [side.a, side.b],
          width: edgeWidth * 2,
          alpha: OUTER_EDGE_ALPHA,
          cap: 'butt',
          join: 'miter',
        }
      : {
          points: [
            lerp(side.corner, side.prev, OUTER_CORNER_ARM_RATIO),
            side.corner,
            lerp(side.corner, side.next, OUTER_CORNER_ARM_RATIO),
          ],
          width: edgeWidth * 2,
          alpha: OUTER_EDGE_ALPHA,
          cap: 'round',
          join: 'miter',
        };

  const bands: FacingStroke[] = BAND_SPECS.map((spec, index) => {
    const offset = edgeWidth + gapWidth + bandWidth * 0.5 + index * (bandWidth + gapWidth);
    return {
      points: bandPoints(side, offset, cellSpan, spec),
      width: bandWidth,
      alpha: spec.alpha,
      cap: 'round',
      join: 'round',
    };
  });

  return { edge, bands };
};
