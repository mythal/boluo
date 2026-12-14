import { type WallStyle } from './boxDrawing';
import { type GridKind, isHexGrid, neighbors } from './geometry';
import { type Point } from './model';

export type HexEdge = 0 | 1 | 2 | 3 | 4 | 5;

export interface HexWallGlyph {
  readonly style: WallStyle;
  readonly edges: readonly HexEdge[];
}

const STYLE_PREFIX: Record<WallStyle, string> = {
  light: '─',
  heavy: '━',
  double: '═',
  rounded: '╭',
};

const PREFIX_STYLE = new Map<string, WallStyle>(
  (Object.entries(STYLE_PREFIX) as [WallStyle, string][]).map(([style, prefix]) => [prefix, style]),
);

/** Edge names in `neighbors(grid, point)` order (`0..5`). */
const POINTY_EDGES = ['E', 'SE', 'SW', 'W', 'NW', 'NE'] as const;
const FLAT_EDGES = ['S', 'SE', 'NE', 'N', 'NW', 'SW'] as const;

/** Canonical clockwise serialization order. */
const POINTY_CANONICAL: readonly HexEdge[] = [0, 1, 2, 3, 4, 5];
const FLAT_CANONICAL: readonly HexEdge[] = [3, 2, 1, 0, 5, 4];

const POINTY_INDEX = new Map<string, HexEdge>(
  POINTY_EDGES.map((name, index) => [name, index as HexEdge]),
);
const FLAT_INDEX = new Map<string, HexEdge>(
  FLAT_EDGES.map((name, index) => [name, index as HexEdge]),
);

export const oppositeHexEdge = (edge: HexEdge): HexEdge => ((edge + 3) % 6) as HexEdge;

const parseDirections = (
  text: string,
  lookup: ReadonlyMap<string, HexEdge>,
): { readonly style: WallStyle; readonly edges: HexEdge[] } | null => {
  if (text.length < 2) return null;
  const style = PREFIX_STYLE.get(text[0]!);
  if (style == null) return null;
  const parts = text.slice(1).split(',');
  const seen = new Set<HexEdge>();
  for (const part of parts) {
    const edge = lookup.get(part);
    if (edge == null || seen.has(edge)) return null;
    seen.add(edge);
  }
  return { style, edges: [...seen] };
};

/** Grid-independent syntax check so `normalizeText` preserves valid hex-wall tokens. */
export const isHexWallText = (text: string): boolean =>
  parseDirections(text, POINTY_INDEX) != null || parseDirections(text, FLAT_INDEX) != null;

export const hexWallGlyph = (grid: GridKind, text: string): HexWallGlyph | null => {
  if (!isHexGrid(grid)) return null;
  const parsed = parseDirections(text, grid === 'hex' ? POINTY_INDEX : FLAT_INDEX);
  if (parsed == null) return null;
  const order = grid === 'hex' ? POINTY_CANONICAL : FLAT_CANONICAL;
  const edges = order.filter((edge) => parsed.edges.includes(edge));
  return { style: parsed.style, edges };
};

export const hexWallCharacter = (
  grid: GridKind,
  style: WallStyle,
  edges: Iterable<HexEdge>,
): string => {
  if (!isHexGrid(grid)) return '';
  const present = new Set(edges);
  if (present.size === 0) return '';
  const names = grid === 'hex' ? POINTY_EDGES : FLAT_EDGES;
  const order = grid === 'hex' ? POINTY_CANONICAL : FLAT_CANONICAL;
  const listed = order.filter((edge) => present.has(edge)).map((edge) => names[edge]);
  return `${STYLE_PREFIX[style]}${listed.join(',')}`;
};

export const hexDirection = (grid: GridKind, from: Point, to: Point): HexEdge | null => {
  if (!isHexGrid(grid)) return null;
  const adjacent = neighbors(grid, from);
  for (let i = 0; i < adjacent.length; i++) {
    const candidate = adjacent[i]!;
    if (candidate.x === to.x && candidate.y === to.y) return i as HexEdge;
  }
  return null;
};
