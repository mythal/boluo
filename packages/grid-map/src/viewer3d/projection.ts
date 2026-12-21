import { boxGlyph, SIDE_NEIGHBORS, type WallStyle } from '../boxDrawing';
import { layoutFor, type Pixel } from '../editor/layout';
import { facingVector } from '../facing';
import { hexWallGlyph } from '../hexWall';
import {
  cellKey,
  getVisibleCellParts,
  highestMaskIndex,
  type GridMap,
  type Layer,
  type VisibleCellParts,
} from '../model';
import { splitCellText } from '../text';

export type Board = Pick<GridMap, 'width' | 'height' | 'grid'>;
export const unit = { x: 0, y: 0, cellSize: 1 };

const NORMAL_ACCENTS = [
  '#5c8a52',
  '#c98834',
  '#d95d39',
  '#b83b5e',
  '#7c4dff',
  '#0d9488',
  '#a16207',
  '#4f46e5',
] as const;

export function layerAccent(kind: Layer['kind'], normalIndex: number): string {
  if (kind === 'draft') return '#0284c7';
  if (kind === 'mask') return '#64748b';
  return NORMAL_ACCENTS[normalIndex % NORMAL_ACCENTS.length]!;
}

export interface PinOffset {
  readonly towardCameraRight: number;
  readonly lift: number;
}

export function overlapPinOffset(order: number, count: number): PinOffset {
  if (count <= 1) return { towardCameraRight: 0, lift: 0 };
  return {
    towardCameraRight: (order % 2 === 0 ? -1 : 1) * 0.52,
    lift: 0.26 + order * 0.68,
  };
}

const DEGREE = Math.PI / 180;
export const DEFAULT_CAMERA_OFFSET = { x: 90, z: 190 };
const DEFAULT_AZIMUTH = Math.atan2(DEFAULT_CAMERA_OFFSET.x, DEFAULT_CAMERA_OFFSET.z);
const SQUARE_SIDE_RANGE = DEFAULT_AZIMUTH + 6 * DEGREE;
const FACING_HYSTERESIS = 4 * DEGREE;

const sideStep = (grid: Board['grid']) => (grid === 'square' ? 90 : 60) * DEGREE;

export function nearestSide(grid: Board['grid'], unwrappedAzimuth: number): number {
  const step = sideStep(grid);
  return Math.round(unwrappedAzimuth / step) * step;
}

export function sideFacing(
  grid: Board['grid'],
  unwrappedAzimuth: number,
  current: number | null,
): number {
  const holdRange = sideStep(grid) / 2 + FACING_HYSTERESIS;
  if (current != null && Math.abs(unwrappedAzimuth - current) <= holdRange) return current;
  return nearestSide(grid, unwrappedAzimuth);
}

export function cardFacing(
  grid: Board['grid'],
  unwrappedAzimuth: number,
  current: number | null,
): number {
  if (grid !== 'square') return sideFacing(grid, unwrappedAzimuth, current);
  const step = 90 * DEGREE;
  if (current != null) {
    const onSide = Math.abs(current / step - Math.round(current / step)) < 0.01;
    const range = onSide ? SQUARE_SIDE_RANGE : step / 2 - SQUARE_SIDE_RANGE;
    if (Math.abs(unwrappedAzimuth - current) <= range + FACING_HYSTERESIS) return current;
  }
  const side = nearestSide(grid, unwrappedAzimuth);
  const offset = unwrappedAzimuth - side;
  return Math.abs(offset) <= SQUARE_SIDE_RANGE ? side : side + (Math.sign(offset) * step) / 2;
}

export const edgeMiddles = (corners: readonly Pixel[]): Pixel[] =>
  corners.map((a, i) => {
    const b = corners[(i + 1) % corners.length]!;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  });

const withoutFloatError = (coordinate: number) => Math.round(coordinate * 1000);

export const endpointKey = ({ center }: Pick<CellShape, 'center'>, arm: Pixel): string =>
  `${withoutFloatError(center.x + arm.x)},${withoutFloatError(center.y + arm.y)}`;

function wallShape(
  grid: Board['grid'],
  text: string,
  corners: Pixel[],
): { style: WallStyle; arms: Pixel[] } | null {
  if (grid !== 'square') {
    const glyph = hexWallGlyph(grid, text);
    if (!glyph) return null;
    const middles = edgeMiddles(corners);
    return { style: glyph.style, arms: glyph.edges.map((i) => middles[i]!) };
  }
  const glyph = boxGlyph(text);
  if (!glyph) return null;
  if (glyph.kind === 'diagonal') {
    return {
      style: 'light',
      arms: corners.filter(
        (_, i) => glyph.lines === 'both' || i % 2 === (glyph.lines === 'rising' ? 1 : 0),
      ),
    };
  }
  return {
    style: glyph.kind === 'arc' ? 'rounded' : glyph.weight,
    arms: glyph.arms.map((side) => ({
      x: SIDE_NEIGHBORS[side].x / 2,
      y: SIDE_NEIGHBORS[side].y / 2,
    })),
  };
}

export const effectiveFocus = (focus: string | null, layers: readonly Layer[]): string | null =>
  layers.length > 1 && layers.some((layer) => layer.id === focus) ? focus : null;

function windForOutwardFaces(corners: Pixel[]): Pixel[] {
  const area = corners.reduce((sum, a, i) => {
    const b = corners[(i + 1) % corners.length]!;
    return sum + a.x * b.y - b.x * a.y;
  }, 0);
  return area < 0 ? [...corners].reverse() : corners;
}

function tile(
  x: number,
  y: number,
  center: Pixel,
  corners: Pixel[],
  grid: Board['grid'],
  parts: VisibleCellParts | null,
) {
  const text = parts?.text?.value.text ?? parts?.facing?.value.text ?? '';
  const wall = wallShape(grid, text, corners);
  const inline = splitCellText(text, grid).inline;
  return {
    x,
    y,
    center,
    corners: windForOutwardFaces(corners),
    parts,
    text,
    inline,
    facing: parts?.facing?.value.facing ?? null,
    arms: wall?.arms ?? [],
    wallStyle: wall?.style,
  };
}
export type Tile = ReturnType<typeof tile>;
export type CellShape = Pick<Tile, 'x' | 'y' | 'center' | 'corners'>;

export function facingYaw(grid: Board['grid'], { facing }: Pick<Tile, 'facing'>): number | null {
  const toward = facing && facingVector(grid, facing);
  return toward ? Math.atan2(toward.ux, toward.uy) : null;
}

export function isCardPiece({ parts, arms }: Tile): boolean {
  const textIsWall = arms.length > 0;
  return !!parts?.badge || (!!parts?.text && !textIsWall);
}

export function project({ width, height, grid }: Board, layers: readonly Layer[], gm: boolean) {
  const layout = layoutFor({ grid });
  let normalIndex = 0;
  const sheets = layers.map(({ id, kind, name, icon }) => ({
    id,
    kind,
    name,
    icon,
    accent: layerAccent(kind, kind === 'normal' ? normalIndex++ : 0),
    tiles: new Map<number, Tile>(),
  }));
  const cells: CellShape[] = [];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const index = cells.length;
      const key = cellKey(x, y);
      const center = layout.center(unit, { x, y });
      const corners = layout
        .corners(unit, { x, y })
        .map((p) => ({ x: p.x - center.x, y: p.y - center.y }));
      cells.push({ x, y, center, corners });
      const lowestVisible = gm ? 0 : Math.max(0, highestMaskIndex(layers, x, y));
      for (let i = lowestVisible; i < layers.length; i++) {
        const layer = layers[i]!;
        const cell = layer.cells[key];
        if (!cell) continue;
        const own = getVisibleCellParts([layer], x, y, { stopAtMask: true, grid });
        sheets[i]!.tiles.set(index, tile(x, y, center, corners, grid, own));
      }
    }
  return {
    ...layout.mapSize({ width, height }, 1),
    board: { width, height, grid },
    cells,
    sheets,
    gm,
  };
}
export type Projection = ReturnType<typeof project>;
export type Sheet = Projection['sheets'][number];

export function isHiddenByFog(
  { gm, board, sheets }: Projection,
  sheetIndex: number,
  { x, y }: CellShape,
): boolean {
  if (gm) return false;
  const index = y * board.width + x;
  return sheets.some(({ kind, tiles }, i) => i > sheetIndex && kind === 'mask' && tiles.has(index));
}

export function sharedEdges(tiles: readonly Tile[]): ReadonlySet<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const tile of tiles)
    for (const middle of edgeMiddles(tile.corners)) {
      const key = endpointKey(tile, middle);
      if (seen.has(key)) shared.add(key);
      else seen.add(key);
    }
  return shared;
}

const FLOOR_HEIGHT = 0.065;
/** A ground above another rises by a step, low enough to read as a layer rather than a cliff. */
const LAYER_STEP = 0.12;

export function stackSheets(sheets: readonly Sheet[]) {
  const levelTops = new Map<number, number[]>();
  const levelGrounds = new Map<number, (string | null)[]>();
  const placements = sheets.map((sheet) =>
    [...sheet.tiles].map(([index, tile]) => {
      let levels = levelTops.get(index);
      if (!levels) levelTops.set(index, (levels = [0]));
      let grounds = levelGrounds.get(index);
      if (!grounds) levelGrounds.set(index, (grounds = [null]));
      const bg = tile.parts?.bg?.value ?? null;
      const top = levels.at(-1)!;
      const y0 = top;
      let height = 0;
      if (sheet.kind === 'mask') {
        height = levels.length > 1 ? 0.12 : 0.86;
        levels.push(top + height);
        grounds.push(bg);
      } else if (bg) {
        height = top > 0 ? LAYER_STEP : FLOOR_HEIGHT;
        levels[levels.length - 1] = y0 + height;
        grounds[grounds.length - 1] = bg;
      }
      return { index, tile, level: levels.length - 1, y0, height };
    }),
  );
  // A later sheet may cover the ground of a level, so its colour is known only once all are stacked.
  const withFloorColors = placements.map((placed) =>
    placed.map((placement) => ({
      ...placement,
      floorColor: levelGrounds.get(placement.index)![placement.level]!,
    })),
  );
  return { levelTops, placements: withFloorColors };
}
