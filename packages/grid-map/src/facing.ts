import { type GridKind } from './geometry';

export const FACINGS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export type Facing = (typeof FACINGS)[number];

export type HexFacing = 'NE' | 'E' | 'SE' | 'SW' | 'W' | 'NW';
export type FlatHexFacing = 'N' | 'NE' | 'SE' | 'S' | 'SW' | 'NW';

export const FACING_ARROWS: Readonly<Record<Facing, string>> = {
  N: '↑',
  NE: '↗',
  E: '→',
  SE: '↘',
  S: '↓',
  SW: '↙',
  W: '←',
  NW: '↖',
};

const ARROW_TO_FACING = new Map<string, Facing>(
  FACINGS.map((facing) => [FACING_ARROWS[facing], facing]),
);

export interface FacingVector {
  readonly ux: number;
  readonly uy: number;
}

const COS30 = Math.sqrt(3) / 2;

const SQUARE_VECTORS: Readonly<Record<Facing, FacingVector>> = {
  N: { ux: 0, uy: -1 },
  NE: { ux: Math.SQRT1_2, uy: -Math.SQRT1_2 },
  E: { ux: 1, uy: 0 },
  SE: { ux: Math.SQRT1_2, uy: Math.SQRT1_2 },
  S: { ux: 0, uy: 1 },
  SW: { ux: -Math.SQRT1_2, uy: Math.SQRT1_2 },
  W: { ux: -1, uy: 0 },
  NW: { ux: -Math.SQRT1_2, uy: -Math.SQRT1_2 },
};

const HEX_VECTORS: Readonly<Record<HexFacing, FacingVector>> = {
  NE: { ux: 0.5, uy: -COS30 },
  E: { ux: 1, uy: 0 },
  SE: { ux: 0.5, uy: COS30 },
  SW: { ux: -0.5, uy: COS30 },
  W: { ux: -1, uy: 0 },
  NW: { ux: -0.5, uy: -COS30 },
};

const FLAT_HEX_VECTORS: Readonly<Record<FlatHexFacing, FacingVector>> = {
  N: { ux: 0, uy: -1 },
  NE: { ux: COS30, uy: -0.5 },
  SE: { ux: COS30, uy: 0.5 },
  S: { ux: 0, uy: 1 },
  SW: { ux: -COS30, uy: 0.5 },
  NW: { ux: -COS30, uy: -0.5 },
};

const VECTORS_BY_GRID: Readonly<Record<GridKind, Readonly<Partial<Record<Facing, FacingVector>>>>> =
  {
    square: SQUARE_VECTORS,
    hex: HEX_VECTORS,
    'flat-hex': FLAT_HEX_VECTORS,
  };

const FACINGS_BY_GRID: Readonly<Record<GridKind, readonly Facing[]>> = {
  square: FACINGS,
  hex: Object.keys(HEX_VECTORS) as readonly HexFacing[],
  'flat-hex': Object.keys(FLAT_HEX_VECTORS) as readonly FlatHexFacing[],
};

export const facingsForGrid = (grid: GridKind): readonly Facing[] => FACINGS_BY_GRID[grid];

export const facingVector = (grid: GridKind, facing: Facing): FacingVector | null =>
  VECTORS_BY_GRID[grid][facing] ?? null;

export const isFacingValidForGrid = (grid: GridKind, facing: Facing): boolean =>
  facingVector(grid, facing) != null;

export const facingToken = (facing: Facing): string => `[${FACING_ARROWS[facing]}]`;

const TRAILING_FACING = /\s*\[([↑↗→↘↓↙←↖])\]\s*$/u;

export const extractLineFacing = (
  firstLine: string,
  grid: GridKind,
): { readonly head: string; readonly facing: Facing | null } => {
  const match = TRAILING_FACING.exec(firstLine);
  if (match == null) return { head: firstLine, facing: null };
  const facing = ARROW_TO_FACING.get(match[1]!);
  if (facing == null || !isFacingValidForGrid(grid, facing)) {
    return { head: firstLine, facing: null };
  }
  const head = firstLine.slice(0, match.index).trimEnd();
  return { head, facing };
};

export const snapFacing = (
  grid: GridKind,
  dx: number,
  dy: number,
  deadzonePx: number,
): Facing | null => {
  const distance = Math.hypot(dx, dy);
  if (distance < deadzonePx) return null;
  const ux = dx / distance;
  const uy = dy / distance;
  let best: Facing | null = null;
  let bestDot = -Infinity;
  const vectors = VECTORS_BY_GRID[grid];
  for (const candidate of FACINGS_BY_GRID[grid]) {
    const vector = vectors[candidate]!;
    const dot = ux * vector.ux + uy * vector.uy;
    if (dot > bestDot) {
      bestDot = dot;
      best = candidate;
    }
  }
  return best;
};
