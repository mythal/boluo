import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Pixel } from '../editor/layout';
import { stone } from './finishes';
import type { PropMotion } from './models/animateVertices';
import { animateFlames, candle, fire, flame } from './models/fire';
import { crown, part } from './models/geometry';
import { markers } from './models/markers';
import { animateMist, distantMist, mist } from './models/mist';
import {
  animateGrain,
  animateGrass,
  GRAIN_TILT,
  animateLeaves,
  broadleaf,
  conifer,
  grain,
  grass,
  herb,
  hole,
  logs,
  mountain,
  snowyMountain,
  mushroom,
  rocks,
  hinged,
} from './models/nature';
import {
  barrel,
  beerMug,
  books,
  diamond,
  key,
  moneyBag,
  MUG_BASE_RADIUS,
  parcel,
  scroll,
  WINE_GLASS_BASE_RADIUS,
  wineGlass,
} from './models/objects';
import {
  bed,
  brickSilhouette,
  brickwork,
  chair,
  coffin,
  door,
  ladder,
  signpost,
  sofa,
  tent,
  tombstone,
  torii,
  windowFrame,
} from './models/structures';
import {
  type Board,
  edgeMiddles,
  endpointKey,
  facingYaw,
  type Sheet,
  type Tile,
} from './projection';

type Stance = 'marker' | 'natural' | 'upfront' | 'casual' | 'between walls';

export interface PropModel {
  readonly symbols: readonly string[];
  readonly stance: Stance;
  /** Lit and solid by default. The others are unlit, and translucent ones cast no shadow. */
  readonly surface?: 'glowing' | 'translucent';
  readonly animate?: (material: T.Material, motion: PropMotion) => void;
  /**
   * Turns its front to the viewer unless walls hold it in place. A leaning model also
   * tips back as the camera rises, because it is hard to recognize from above.
   */
  readonly front?: 'turns' | 'turns and leans';
  /** Distance from the pivot to the back of a wide base when tipping it up. */
  readonly leanRadius?: number;
  /** Silhouette at overview scale, where separate leaves and blades are subpixel. */
  readonly overview?: (corners: readonly Pixel[]) => T.BufferGeometry;
  /** Fills its cell or touches walls, so it must not spread sideways. */
  readonly rigid?: boolean;
  /** Built from the cell's outline, so turning it to a facing would push it into neighbors. */
  readonly cellShaped?: boolean;
  readonly parts: (corners: readonly Pixel[]) => T.BufferGeometry[];
}

const BRICKS: PropModel = {
  symbols: ['🧱'],
  stance: 'upfront',
  rigid: true,
  cellShaped: true,
  parts: brickwork,
  overview: brickSilhouette,
};

const wallOpening = {
  stance: 'between walls',
  front: 'turns',
  rigid: true,
} as const;

export const PROP_MODELS: readonly PropModel[] = [
  ...markers,
  {
    symbols: ['🕯️', '蜡烛', '蠟燭'],
    stance: 'upfront',
    front: 'turns and leans',
    parts: candle,
    animate: animateFlames,
  },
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
    animate: animateLeaves,
    overview: () => crown('#37794c', 0.37, 0.97, 0.1),
  },
  {
    symbols: ['🌳', '树', '樹'],
    stance: 'natural',
    parts: broadleaf,
    animate: animateLeaves,
    overview: () =>
      part(new T.IcosahedronGeometry(0.39), '#80ab4c', (g) => g.translate(0, 0.66, 0)),
  },
  {
    symbols: ['草'],
    stance: 'natural',
    parts: grass,
    animate: animateGrass,
    overview: () => hinged(crown('#71a350', 0.27, 0.37, 0), [0, 0], 0.34),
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
    surface: 'glowing',
    front: 'turns and leans',
    parts: fire,
    animate: animateFlames,
    overview: () => flame(0.88, 0.35, 0, 0.4),
  },
  {
    symbols: ['🌫️', '雾', '霧', '雾气', '霧氣'],
    stance: 'casual',
    surface: 'translucent',
    parts: mist,
    overview: distantMist,
    animate: animateMist,
  },
  { symbols: ['⛺', '帐篷', '帳篷'], stance: 'upfront', front: 'turns', parts: tent },
  { symbols: ['山', '⛰️'], stance: 'natural', parts: mountain },
  { symbols: ['🏔️', '雪山'], stance: 'natural', parts: snowyMountain },
  { symbols: ['🕳️'], stance: 'upfront', parts: hole },
  { symbols: ['🪧'], stance: 'upfront', front: 'turns and leans', parts: signpost },
  {
    symbols: ['🪜', '梯', '梯子', '木梯'],
    stance: 'upfront',
    front: 'turns and leans',
    parts: ladder,
  },
  { symbols: ['⚰️', '棺材'], stance: 'upfront', parts: coffin },
  { symbols: ['📚', '书堆', '書堆'], stance: 'upfront', front: 'turns', parts: books },
  { symbols: ['📜', '卷轴', '卷軸'], stance: 'upfront', front: 'turns and leans', parts: scroll },
  { symbols: ['🛏️', '床'], stance: 'upfront', front: 'turns', parts: bed },
  {
    symbols: ['🌾', '稻穗'],
    stance: 'natural',
    parts: grain,
    animate: animateGrain,
    overview: () => hinged(crown('#e8b331', 0.29, 0.88, 0), [0, 0], GRAIN_TILT),
  },
  {
    symbols: ['🌿', '草药', '草藥'],
    stance: 'natural',
    parts: herb,
    animate: animateGrass,
    overview: () => hinged(crown('#62ac48', 0.34, 0.57, 0), [0, 0], 0.2),
  },
  { symbols: ['🪵', '原木', '木柴'], stance: 'casual', parts: logs },
  { symbols: ['🛋️', '沙发', '沙發'], stance: 'upfront', front: 'turns', parts: sofa },
  {
    symbols: ['🍺', '啤酒'],
    stance: 'upfront',
    front: 'turns and leans',
    leanRadius: MUG_BASE_RADIUS,
    parts: beerMug,
  },
  {
    symbols: ['🍷', '红酒', '紅酒', '葡萄酒'],
    stance: 'upfront',
    front: 'turns and leans',
    leanRadius: WINE_GLASS_BASE_RADIUS,
    parts: wineGlass,
  },
  { symbols: ['🛢️', '桶', '木桶', '油桶'], stance: 'casual', parts: barrel },
  { symbols: ['🪑'], stance: 'upfront', front: 'turns', parts: chair },
  { symbols: ['🗝️'], stance: 'upfront', front: 'turns', parts: key },
  { symbols: ['💎'], stance: 'casual', parts: diamond },
  { symbols: ['📦', '箱'], stance: 'upfront', front: 'turns', parts: parcel },
  { symbols: ['💰'], stance: 'casual', front: 'turns', parts: moneyBag },
  { symbols: ['🪦'], stance: 'upfront', front: 'turns and leans', parts: tombstone },
  {
    symbols: ['⛩️', '鸟居', '鳥居'],
    ...wallOpening,
    front: 'turns and leans',
    parts: torii,
  },
  {
    symbols: ['🚪', '门', '門'],
    ...wallOpening,
    parts: door,
  },
  {
    symbols: ['🪟', '窗', '窗户', '窗戶'],
    ...wallOpening,
    parts: windowFrame,
  },
];

const withoutEmojiSelector = (text: string) => text.replaceAll('\uFE0F', '');

const MODEL_BY_SYMBOL = new Map(
  PROP_MODELS.flatMap((model) =>
    model.symbols.map((symbol) => [withoutEmojiSelector(symbol), model] as const),
  ),
);

export const propModelOf = ({ inline }: Tile): PropModel | undefined =>
  MODEL_BY_SYMBOL.get(withoutEmojiSelector(inline));

/** Parts without an animation attribute that others have stay still, with zeros in its place. */
function fillMissingAttributes(geometries: readonly T.BufferGeometry[]) {
  const itemSizes = new Map(
    geometries.flatMap(({ attributes }) =>
      Object.entries(attributes).map(([name, { itemSize }]) => [name, itemSize] as const),
    ),
  );
  for (const geometry of geometries) {
    const { count } = geometry.getAttribute('position');
    for (const [name, itemSize] of itemSizes) {
      if (geometry.hasAttribute(name)) continue;
      const zeros = new Float32Array(count * itemSize);
      geometry.setAttribute(name, new T.BufferAttribute(zeros, itemSize));
    }
  }
}

export function propGeometries(model: PropModel, corners: readonly Pixel[]) {
  const parts = model.parts(corners);
  const overview = model.overview?.(corners);
  fillMissingAttributes(overview ? [...parts, overview] : parts);
  const detailed = mergeGeometries(parts);
  parts.forEach((geometry) => geometry.dispose());
  return { detailed, overview };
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
      // A stub such as ╴ stops mid-cell to leave a wider opening, but still frames it.
      if (arms.length === 1) ends.add(endpointKey(tile, { x: -arms[0]!.x, y: -arms[0]!.y }));
    }
  return ends;
}

export function propPlacer(
  grid: Board['grid'],
  sheets: readonly Pick<Sheet, 'tiles'>[],
): (tile: Tile) => PropPlacement {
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
    const { stance, front, cellShaped } = propModelOf(tile) ?? {};
    const wallYaw = stance === 'between walls' ? yawAlongWall(tile) : null;
    if (wallYaw != null) return { yaw: wallYaw, size: 1, facesViewer: false };
    const size = stance === 'natural' ? naturalPlacement(tile).size : 1;
    const yaw = cellShaped ? null : facingYaw(grid, tile);
    if (yaw != null) return { yaw, size, facesViewer: false };
    const hasFront = front != null;
    if (stance === 'natural') return { ...naturalPlacement(tile), facesViewer: hasFront };
    if (stance === 'casual') return { ...casualPlacement(tile), facesViewer: hasFront };
    return { yaw: 0, size: 1, facesViewer: hasFront };
  };
}
