import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Pixel } from '../editor/layout';
import { stone } from './finishes';
import { candle, fire, flame } from './models/fire';
import { crown, part } from './models/geometry';
import { markers } from './models/markers';
import { broadleaf, conifer, grass, hole, mountain, mushroom, rocks } from './models/nature';
import { diamond, key, moneyBag, parcel } from './models/objects';
import { brickSilhouette, brickwork, chair, door, signpost, tombstone } from './models/structures';
import { edgeMiddles, endpointKey, type Sheet, type Tile } from './projection';

type Stance = 'marker' | 'natural' | 'upfront' | 'casual' | 'between walls';

export interface PropModel {
  readonly symbols: readonly string[];
  readonly stance: Stance;
  readonly glows?: boolean;
  /**
   * Turns its front to the viewer unless walls hold it in place. A leaning model also
   * tips back as the camera rises, because it is hard to recognize from above.
   */
  readonly front?: 'turns' | 'turns and leans';
  /** Silhouette at overview scale, where separate leaves and blades are subpixel. */
  readonly overview?: (corners: readonly Pixel[]) => T.BufferGeometry;
  /** Fills its cell or touches walls, so it must not spread sideways. */
  readonly rigid?: boolean;
  readonly parts: (corners: readonly Pixel[]) => T.BufferGeometry[];
}

const BRICKS: PropModel = {
  symbols: ['🧱'],
  stance: 'upfront',
  rigid: true,
  parts: brickwork,
  overview: brickSilhouette,
};

export const PROP_MODELS: readonly PropModel[] = [
  ...markers,
  { symbols: ['🕯️', '蜡烛', '蠟燭'], stance: 'upfront', front: 'turns and leans', parts: candle },
  {
    symbols: ['🍄', '蘑菇'],
    stance: 'natural',
    parts: () => mushroom(true),
    overview: () => crown('#db382b', 0.36, 0.35, 0.29),
  },
  {
    symbols: ['🍄‍🟫'],
    stance: 'natural',
    parts: () => mushroom(false),
    overview: () => crown('#a66b40', 0.36, 0.35, 0.29),
  },
  BRICKS,
  {
    symbols: ['🌲'],
    stance: 'natural',
    parts: conifer,
    overview: () => crown('#37794c', 0.37, 0.97, 0.1),
  },
  {
    symbols: ['🌳', '树', '樹'],
    stance: 'natural',
    parts: broadleaf,
    overview: () =>
      part(new T.IcosahedronGeometry(0.39), '#80ab4c', (g) => g.translate(0, 0.66, 0)),
  },
  {
    symbols: ['草'],
    stance: 'natural',
    parts: grass,
    overview: () => crown('#71a350', 0.27, 0.37, 0),
  },
  {
    symbols: ['🪨', '石'],
    stance: 'natural',
    parts: rocks,
    overview: () =>
      part(new T.IcosahedronGeometry(0.36), stone.ash, (g) =>
        g.scale(1, 0.65, 0.94).translate(0, 0.15, 0),
      ),
  },
  {
    symbols: ['🔥'],
    stance: 'natural',
    glows: true,
    front: 'turns and leans',
    parts: fire,
    overview: () => flame(0.88, 0.35, 0, 0.4),
  },
  { symbols: ['山', '⛰️'], stance: 'natural', parts: mountain },
  { symbols: ['🕳️'], stance: 'upfront', parts: hole },
  { symbols: ['🪧'], stance: 'upfront', front: 'turns and leans', parts: signpost },
  { symbols: ['🪑'], stance: 'upfront', front: 'turns', parts: chair },
  { symbols: ['🗝️'], stance: 'upfront', front: 'turns', parts: key },
  { symbols: ['💎'], stance: 'casual', parts: diamond },
  { symbols: ['📦', '箱'], stance: 'upfront', front: 'turns', parts: parcel },
  { symbols: ['💰'], stance: 'casual', front: 'turns', parts: moneyBag },
  { symbols: ['🪦'], stance: 'upfront', front: 'turns and leans', parts: tombstone },
  {
    symbols: ['🚪', '门', '門'],
    stance: 'between walls',
    front: 'turns',
    rigid: true,
    parts: door,
  },
];

const withoutEmojiSelector = (text: string) => text.replaceAll('\uFE0F', '');

const MODEL_BY_SYMBOL = new Map(
  PROP_MODELS.flatMap((model) =>
    model.symbols.map((symbol) => [withoutEmojiSelector(symbol), model] as const),
  ),
);

export const propModelOf = ({ inline, parts }: Tile): PropModel | undefined =>
  parts?.badge ? undefined : MODEL_BY_SYMBOL.get(withoutEmojiSelector(inline));

export function propGeometry(model: PropModel, corners: readonly Pixel[]) {
  const parts = model.parts(corners);
  const merged = mergeGeometries(parts);
  parts.forEach((geometry) => geometry.dispose());
  return merged;
}

export interface PropPlacement {
  readonly yaw: number;
  readonly size: number;
  readonly facesViewer: boolean;
}

export function noise({ x, y }: Tile, seed: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + seed) * 43758.5453;
  return value - Math.floor(value);
}

const naturalPlacement = (tile: Tile) => ({
  yaw: noise(tile, 0) * Math.PI * 2,
  size: 0.88 + noise(tile, 1) * 0.2,
});

const casualPlacement = (tile: Tile) => ({
  yaw: (noise(tile, 0) - 0.5) * 0.8,
  size: 1,
});

function findWallEnds(sheets: readonly Pick<Sheet, 'tiles'>[]): ReadonlySet<string> {
  const ends = new Set<string>();
  for (const { tiles } of sheets)
    for (const tile of tiles.values()) {
      const arms = propModelOf(tile) === BRICKS ? edgeMiddles(tile.corners) : tile.arms;
      for (const arm of arms) ends.add(endpointKey(tile, arm));
      // A stub such as ╴ stops mid-cell to leave a wider doorway, but still frames the door.
      if (arms.length === 1) ends.add(endpointKey(tile, { x: -arms[0]!.x, y: -arms[0]!.y }));
    }
  return ends;
}

export function propPlacer(sheets: readonly Pick<Sheet, 'tiles'>[]): (tile: Tile) => PropPlacement {
  let wallEnds: ReadonlySet<string> | undefined;

  function yawAlongWall(tile: Tile): number | null {
    const ends = (wallEnds ??= findWallEnds(sheets));
    const sides = edgeMiddles(tile.corners);
    let mostWalls = 0;
    let yaw: number | null = null;
    sides.slice(0, sides.length / 2).forEach((side, i) => {
      const opposite = sides[i + sides.length / 2]!;
      const walls = [side, opposite].filter((s) => ends.has(endpointKey(tile, s))).length;
      if (walls <= mostWalls) return;
      mostWalls = walls;
      const right = side.x > opposite.x ? side : opposite;
      yaw = -Math.atan2(right.y, right.x);
    });
    return yaw;
  }

  return (tile) => {
    const { stance, front } = propModelOf(tile) ?? {};
    const hasFront = front != null;
    if (stance === 'natural') return { ...naturalPlacement(tile), facesViewer: hasFront };
    if (stance === 'casual') return { ...casualPlacement(tile), facesViewer: hasFront };
    const wallYaw = stance === 'between walls' ? yawAlongWall(tile) : null;
    return { yaw: wallYaw ?? 0, size: 1, facesViewer: hasFront && wallYaw == null };
  };
}
