import { boxGlyph } from './boxDrawing';
import { type GridKind } from './geometry';
import { type Color } from './model';
import { isSingleEmoji } from './text';

export const PALETTE: readonly Color[] = [
  '#1f2937',
  '#9ca3af',
  '#e5e7eb',
  '#78350f',
  '#d6b98c',
  '#166534',
  '#86efac',
  '#1d4ed8',
  '#93c5fd',
  '#b91c1c',
  '#fca5a5',
  '#c2410c',
  '#facc15',
  '#7e22ce',
  '#d8b4fe',
  '#ffffff',
];

export const PALETTE_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;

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
      '🌴', '🍄', '🌱', '🍂', '🍁', '☘️', '🌸', '🌻', '🪵', '🧊', '🪸', '🗻',
      '🏕️', '⛺', '🏠', '🏚️', '🏰', '🏯', '🛕', '⛪', '🕌', '🏛️', '🗿', '🏗️',
      '🏢', '🏥', '🏫', '🏭', '🏪',
    ],
  },
  {
    id: 'object',
    symbols: [
      '🚪', '🪟', '📦', '🪑', '🛏️', '🗝️', '💰', '💎', '📜', '⚱️', '🪜', '⛲', '🕯️',
      '🛡️', '⚔️', '🗡️', '🏹', '🪓', '🔨', '⛏️', '🪄', '🔮', '🧪', '⚗️', '📖',
      '📚', '🗺️', '🧭', '⏳', '🕰️', '🪙', '👑', '💍', '🏺', '🧰', '🪣', '🛢️',
      '🍖', '🍞', '🍺', '🍷', '🪦', '⚰️', '🪞', '🎁',
      '🔦', '🔋', '📻', '📱', '💻', '📷', '🧯',
    ],
  },
  {
    id: 'effect',
    symbols: [
      '🔥', '💧', '❄️', '⚡', '☠️', '💨', '✨', '🌫️', '🕸️', '🪤', '💥', '🩸', '🌀',
      '☀️', '🌙', '☁️', '🌧️', '⛈️', '🌩️', '🌪️', '🌈', '💫', '🌟', '💦', '🫧',
      '🌑', '♨️', '☢️', '☣️', '🧲', '🎵', '💤', '💢', '💔', '❤️', '💚', '💙',
      '💜', '🖤', '🍀', '🧿',
      '💡', '🔊', '🔇',
    ],
  },
  {
    id: 'creature',
    symbols: [
      '👤', '👥', '🧑', '🧒', '🧓', '🧍', '🚶',
      '🧙', '🧝', '🧛', '🧟', '👹', '👻', '💀', '🐉', '🐺', '🕷️', '🐀', '🦇', '🐍',
      '🧚', '🧜', '🧞', '🥷', '🤺', '🧌', '👺', '👽', '🤖', '👾', '🦄', '🐲',
      '🦖', '🦂', '🐊', '🐻', '🐗', '🐎', '🦅', '🦉', '🐈', '🐕', '🐸', '🐙',
      '🦑', '🦈', '🐝', '🐌',
    ],
  },
  {
    id: 'marker',
    symbols: [
      '⭐', '❗', '❓', '⬆️', '⬇️', '⬅️', '➡️', '❌', '⭕', '🚩', '🎯', '🔒', '📍',
      '✅', '❎', '🔴', '🟠', '🟡', '🟢', '🔵', '🟣', '⚫', '⚪', '🟥', '🟧',
      '🟨', '🟩', '🟦', '🟪', '⬛', '⬜', '🔺', '🔻', '🔶', '🔷', '↗️', '↘️',
      '↙️', '↖️', '🏁', '🚫', '⚠️', '🔓', '💬', '🔁',
      '👁️', '👣', '🐾', '📢', '🚧', '🛑',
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

export const isSymbol = (text: string): boolean => isSingleEmoji(text) || boxGlyph(text) != null;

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
