import { type Color } from './model';

/**
 * Fixed palette. The map canvas is always white, so these are chosen to read well on white
 * and to stay distinguishable from each other.
 */
export const PALETTE: readonly Color[] = [
  '#1f2937', // ink
  '#9ca3af', // stone
  '#e5e7eb', // floor
  '#78350f', // wood
  '#d6b98c', // sand
  '#166534', // forest
  '#86efac', // grass
  '#1d4ed8', // deep water
  '#93c5fd', // water
  '#b91c1c', // blood
  '#fca5a5', // light red
  '#c2410c', // fire
  '#facc15', // gold
  '#7e22ce', // magic
  '#d8b4fe', // light purple
  '#ffffff', // white
];

/** Digit keys selecting the palette colors at the same index, in keyboard order. */
export const PALETTE_DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;

export type EmojiGroupId = 'terrain' | 'object' | 'effect' | 'creature' | 'marker';

export interface EmojiGroup {
  readonly id: EmojiGroupId;
  readonly emojis: readonly string[];
}

/** Recommended emoji for maps, grouped. Users can still type any emoji or text. */
export const EMOJI_GROUPS: readonly EmojiGroup[] = [
  {
    id: 'terrain',
    emojis: ['🧱', '🪨', '🌲', '🌳', '🌵', '🌾', '⛰️', '🌊', '🕳️', '🏔️', '🌉', '🛖'],
  },
  {
    id: 'object',
    emojis: ['🚪', '🪟', '📦', '🪑', '🛏️', '🗝️', '💰', '💎', '📜', '⚱️', '🪜', '⛲'],
  },
  {
    id: 'effect',
    emojis: ['🔥', '💧', '❄️', '⚡', '☠️', '💨', '✨', '🌫️', '🕸️', '🪤', '💥', '🩸'],
  },
  {
    id: 'creature',
    emojis: ['🧙', '🧝', '🧛', '🧟', '👹', '👻', '💀', '🐉', '🐺', '🕷️', '🐀', '🦇'],
  },
  {
    id: 'marker',
    emojis: ['⭐', '❗', '❓', '⬆️', '⬇️', '⬅️', '➡️', '❌', '⭕', '🚩', '🎯', '🔒'],
  },
];
