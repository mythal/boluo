export type Side = 'up' | 'right' | 'down' | 'left';

export const SIDE_NEIGHBORS = {
  up: { opposite: 'down', x: 0, y: -1 },
  right: { opposite: 'left', x: 1, y: 0 },
  down: { opposite: 'up', x: 0, y: 1 },
  left: { opposite: 'right', x: -1, y: 0 },
} as const;

export type LineWeight = 'light' | 'heavy' | 'double';

export type BoxGlyph =
  | { readonly kind: 'arms'; readonly weight: LineWeight; readonly arms: readonly Side[] }
  | { readonly kind: 'arc'; readonly arms: readonly [Side, Side] }
  | { readonly kind: 'diagonal'; readonly lines: 'rising' | 'falling' | 'both' };

const SIDES: Record<string, Side> = { U: 'up', R: 'right', D: 'down', L: 'left' };

const SHAPES = ['LR', 'UD', 'RD', 'LD', 'UR', 'UL', 'URD', 'ULD', 'LRD', 'ULR', 'ULRD'];
const HALF_SHAPES = ['L', 'U', 'R', 'D'];

const parseSides = (shape: string): Side[] => [...shape].map((letter) => SIDES[letter]!);

const GLYPHS = new Map<string, BoxGlyph>();
const define = (weight: LineWeight, chars: Iterable<string>, shapes: readonly string[]) => {
  [...chars].forEach((char, index) => {
    GLYPHS.set(char, { kind: 'arms', weight, arms: parseSides(shapes[index]!) });
  });
};
define('light', '─│┌┐└┘├┤┬┴┼', SHAPES);
define('light', '╴╵╶╷', HALF_SHAPES);
define('heavy', '━┃┏┓┗┛┣┫┳┻╋', SHAPES);
define('heavy', '╸╹╺╻', HALF_SHAPES);
define('double', '═║╔╗╚╝╠╣╦╩╬', SHAPES);
// Boluo uses a variation selector on one-sided glyphs to store a double endpoint as cell text.
define(
  'double',
  [...'╴╵╶╷'].map((char) => char + '\uFE00'),
  HALF_SHAPES,
);
for (const [char, shape] of [
  ['╭', 'RD'],
  ['╮', 'LD'],
  ['╯', 'UL'],
  ['╰', 'UR'],
] as const) {
  const [a, b] = parseSides(shape);
  GLYPHS.set(char, { kind: 'arc', arms: [a!, b!] });
}

GLYPHS.set('╱', { kind: 'diagonal', lines: 'rising' });
GLYPHS.set('╲', { kind: 'diagonal', lines: 'falling' });
GLYPHS.set('╳', { kind: 'diagonal', lines: 'both' });

export const boxGlyph = (text: string): BoxGlyph | null => GLYPHS.get(text) ?? null;

export type WallStyle = LineWeight | 'rounded';

const characterKey = (style: WallStyle, arms: Iterable<Side>) =>
  `${style}:${[...arms].sort().join(',')}`;

const WALL_CHARACTERS = new Map<string, string>();
for (const [text, glyph] of GLYPHS) {
  if (glyph.kind === 'diagonal') continue;
  WALL_CHARACTERS.set(
    characterKey(glyph.kind === 'arc' ? 'rounded' : glyph.weight, glyph.arms),
    text,
  );
}

export const wallCharacter = (style: WallStyle, arms: ReadonlySet<Side>): string => {
  return (
    WALL_CHARACTERS.get(characterKey(style, arms)) ??
    (style === 'rounded' ? WALL_CHARACTERS.get(characterKey('light', arms)) : undefined) ??
    ''
  );
};

export interface Segment {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface BoxShapes {
  /** They overlap: fill them as one path with the nonzero rule. */
  readonly fill: readonly Rect[];
  /** Cut out of `fill` with the even-odd rule, so they must not overlap. */
  readonly cut: readonly Rect[];
  readonly arc: { readonly cx: number; readonly cy: number; readonly r: number } | null;
  /** They run past the cell's corners: clip them to the cell. */
  readonly segments: readonly Segment[];
  readonly lineWidth: number;
}

const LIGHT = 0.08;
const HEAVY = 0.18;
const DOUBLE_RAIL = 0.07;
const DOUBLE_GAP = 0.09;

const armRect = (side: Side, size: number, width: number, reach: number, inset = 0): Rect => {
  const c = size / 2;
  const across = c - width / 2;
  const length = c + reach - inset;
  switch (side) {
    case 'up':
      return { x: across, y: inset, width, height: length };
    case 'down':
      return { x: across, y: c - reach, width, height: length };
    case 'left':
      return { x: inset, y: across, width: length, height: width };
    case 'right':
      return { x: c - reach, y: across, width: length, height: width };
  }
};

export const boxShapes = (
  glyph: BoxGlyph,
  size: number,
  singleJoins: readonly Side[] = [],
): BoxShapes => {
  const light = Math.max(1, size * LIGHT);
  if (glyph.kind === 'arc') {
    const [a, b] = glyph.arms;
    const has = (side: Side) => a === side || b === side;
    const cx = has('right') ? size : 0;
    const cy = has('down') ? size : 0;
    return { fill: [], cut: [], arc: { cx, cy, r: size / 2 }, segments: [], lineWidth: light };
  }
  if (glyph.kind === 'diagonal') {
    const past = light;
    const rising: Segment = { x1: -past, y1: size + past, x2: size + past, y2: -past };
    const falling: Segment = { x1: -past, y1: -past, x2: size + past, y2: size + past };
    const segments = { rising: [rising], falling: [falling], both: [rising, falling] }[glyph.lines];
    return { fill: [], cut: [], arc: null, segments, lineWidth: light };
  }
  const { weight, arms } = glyph;
  if (weight !== 'double') {
    const width = weight === 'light' ? light : Math.max(2, size * HEAVY);
    const fill = arms.map((side) => armRect(side, size, width, width / 2));
    return { fill, cut: [], arc: null, segments: [], lineWidth: width };
  }
  const gap = Math.max(1, size * DOUBLE_GAP);
  const outer = gap + 2 * Math.max(1, size * DOUBLE_RAIL);
  const center: Rect = { x: (size - gap) / 2, y: (size - gap) / 2, width: gap, height: gap };
  return {
    fill: arms.map((side) => armRect(side, size, outer, outer / 2)),
    cut: [
      center,
      // Close the gap at an edge that meets a single stroke so the center of that stroke joins.
      ...arms.map((side) =>
        armRect(side, size, gap, -gap / 2, singleJoins.includes(side) ? gap : 0),
      ),
    ],
    arc: null,
    segments: [],
    lineWidth: outer,
  };
};
