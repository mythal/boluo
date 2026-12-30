import { boxGlyph } from './boxDrawing';
import { type GridKind } from './geometry';
import { type Color } from './model';
import { isSingleEmoji } from './text';

interface NamedColor {
  readonly name: string;
  readonly color: Color;
}

/** Each number key, from 1, switches between the two colors of its pair. */
export const COLOR_PAIRS = [
  [
    { name: 'charcoal', color: '#1f2937' },
    { name: 'white', color: '#ffffff' },
  ],
  [
    { name: 'gray', color: '#8b939c' },
    { name: 'lightGray', color: '#d3d7dc' },
  ],
  [
    { name: 'brown', color: '#b0703f' },
    { name: 'sand', color: '#ead4aa' },
  ],
  [
    { name: 'darkGreen', color: '#346524' },
    { name: 'lightGreen', color: '#84b868' },
  ],
  [
    { name: 'blue', color: '#3b5dc9' },
    { name: 'lightBlue', color: '#6fb7dc' },
  ],
  [
    { name: 'red', color: '#b91c1c' },
    { name: 'lightRed', color: '#fca5a5' },
  ],
  [
    { name: 'orange', color: '#f77622' },
    { name: 'yellow', color: '#facc15' },
  ],
  [
    { name: 'purple', color: '#8e3fb5' },
    { name: 'lightPurple', color: '#cda5f3' },
  ],
] as const satisfies readonly (readonly [NamedColor, NamedColor])[];

export type PresetColor = (typeof COLOR_PAIRS)[number][number];

type PaletteSwatch = PresetColor & {
  /** What to type to get from another pair to this color. */
  readonly keys: string;
};

/** The pairs are the columns when laid out in rows of `COLOR_PAIRS.length`. */
export const PALETTE: readonly PaletteSwatch[] = [
  ...COLOR_PAIRS.map(([preset], index) => ({ ...preset, keys: `${index + 1}` })),
  ...COLOR_PAIRS.map(([, preset], index) => ({ ...preset, keys: `${index + 1}`.repeat(2) })),
];

const PRESET_COLORS: readonly PresetColor[] = COLOR_PAIRS.flat();

export const presetColor = (name: PresetColor['name']): Color =>
  PRESET_COLORS.find((preset) => preset.name === name)!.color;

export const findPresetColor = (color: Color): PresetColor | undefined =>
  PRESET_COLORS.find((preset) => preset.color === color);

export const colorForDigit = (digit: number, current: Color): Color | null => {
  const pair = COLOR_PAIRS[digit - 1];
  if (pair == null) return null;
  const [first, second] = pair;
  return current === first.color ? second.color : first.color;
};

export type SymbolGroupId = 'line' | 'terrain' | 'object' | 'effect' | 'creature' | 'marker';

/** The line group is laid out for it. */
export const SYMBOL_COLUMNS = 7;

export interface SymbolGroup {
  readonly id: SymbolGroupId;
  readonly symbols: readonly string[];
}

// prettier-ignore
export const SYMBOL_GROUPS: readonly SymbolGroup[] = [
  {
    id: 'terrain',
    // No scenery emoji such as 🌉 or 🏞️: their square backdrops would cover the cell's color.
    symbols: [
      '🧱', '🪨', '🌲', '🌳', '🌵', '🌾', '⛰️', '🌊', '🕳️', '🏔️', '🌿', '🛖', '🌋',
      '🌴', '🍄', '🌱', '🪵', '🧊', '⛺', '🏠', '🏚️', '🏰', '🏯', '⛩️', '⛪', '🏛️', '🗿',
      '🏢', '🏥', '🏭',
    ],
  },
  {
    id: 'object',
    symbols: [
      '🚪', '🪟', '📦', '🪑', '🛋️', '🛏️', '🗝️', '💰', '💎', '📜', '🪜', '⛲', '🕯️',
      '🛡️', '⚔️', '🗡️', '🏹', '🪓', '⛏️', '🪄', '🔮', '🧪', '⚗️', '📖', '📚',
      '🗺️', '🧭', '⏳', '🕰️', '👑', '💍', '🧰', '🪣', '🛢️', '🍖', '🍺', '🍷', '🪦',
      '⚰️', '🦴', '🪞', '⚙️', '⛓️', '💣', '🔔', '🛶', '⚓', '🪧', '🔦', '📻', '📱',
      '💻', '📷',
    ],
  },
  {
    id: 'effect',
    symbols: [
      '🔥', '💧', '❄️', '⚡', '☠️', '💨', '✨', '🌫️', '🕸️', '🪤', '💥', '🩸', '🌀',
      '☀️', '🌙', '🌪️', '☢️', '☣️', '🎵', '💤', '💢', '💔', '❤️', '💡', '🔊', '🔇',
    ],
  },
  {
    id: 'creature',
    symbols: [
      '👤', '👥', '🧙', '🧝', '🧛', '🧟', '👹', '👻', '💀', '🐉', '🐺', '🕷️', '🐀',
      '🦇', '🐍', '🥷', '🤺', '🧌', '👽', '🤖', '👾', '🦂', '🐻', '🐗', '🐎', '🦅',
      '🦉', '🐈', '🐕', '🐸', '🐙', '🦈', '🐌',
    ],
  },
  {
    id: 'marker',
    symbols: [
      '⭐', '❗', '❓', '↑', '↓', '←', '→', '↗', '↘', '↙', '↖', '↔', '↕', '↻', '↺',
      '❌', '⭕', '🚩', '🎯', '🎲', '🔒', '📍', '✅',
      '🔴', '🟠', '🟡', '🟢', '🔵', '🟣', '⚫', '⚪', '○', '△', '□', '◇', '🔺', '🔻', '🔶', '🔷',
      '🚫', '⚠️', '🔓', '💬', '🔁', '👁️', '👣', '♂', '♀', '☥', '🚧', '🛑',
    ],
  },
  {
    id: 'line',
    symbols: [
      '┌', '┬', '┐', '╭', '╵', '╮', '│',
      '├', '┼', '┤', '╴', '╳', '╶', '─',
      '└', '┴', '┘', '╰', '╷', '╯',
      '┏', '┳', '┓', '┃', '╔', '╦', '╗',
      '┣', '╋', '┫', '━', '╠', '╬', '╣',
      '┗', '┻', '┛', '╱', '╚', '╩', '╝',
      '╸', '╹', '╻', '╺', '╲', '║', '═',
    ],
  },
];

export type SymbolTarget = 'text' | 'badge';

const PRESET_SYMBOLS = new Set(SYMBOL_GROUPS.flatMap(({ symbols }) => symbols));

export const isSymbol = (text: string, target: SymbolTarget = 'text'): boolean => {
  if (boxGlyph(text) != null) return target === 'text';
  return isSingleEmoji(text) || PRESET_SYMBOLS.has(text);
};

export const allowsLines = (grid: GridKind, target: SymbolTarget): boolean =>
  grid === 'square' && target === 'text';

const BADGE_FIRST: readonly SymbolGroupId[] = ['marker', 'effect'];

const BADGE_GROUPS: readonly SymbolGroup[] = [
  ...BADGE_FIRST.map((id) => SYMBOL_GROUPS.find((group) => group.id === id)!),
  ...SYMBOL_GROUPS.filter(({ id }) => id !== 'line' && !BADGE_FIRST.includes(id)),
];

const TEXT_GROUPS_WITHOUT_LINES = SYMBOL_GROUPS.filter(({ id }) => id !== 'line');

export const symbolGroupsFor = (grid: GridKind, target: SymbolTarget): readonly SymbolGroup[] => {
  if (target === 'badge') return BADGE_GROUPS;
  return allowsLines(grid, target) ? SYMBOL_GROUPS : TEXT_GROUPS_WITHOUT_LINES;
};
