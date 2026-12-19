import { BoundedCache } from './boundedCache';
import { boxGlyph } from './boxDrawing';
import { isHexWallText } from './hexWall';

export const MAX_INLINE_TEXT_GRAPHEMES = 4;
export const MAX_TEXT_GRAPHEMES = 200;
/** A coarse input limit in UTF-16 units, since one grapheme can take several. */
export const MAX_TEXT_INPUT_LENGTH = MAX_TEXT_GRAPHEMES * 4;
export const MAX_BADGE_GRAPHEMES = 4;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export const graphemes = (text: string): string[] =>
  Array.from(segmenter.segment(text), ({ segment }) => segment);

const leadingGraphemes = (text: string, count: number): string[] => {
  const result: string[] = [];
  for (const { segment } of segmenter.segment(text)) {
    result.push(segment);
    if (result.length >= count) break;
  }
  return result;
};

const trimCellText = (text: string): string => text.replace(/\r\n?/g, '\n').trim();

export const cellTextLength = (text: string): number => graphemes(trimCellText(text)).length;

export const normalizeText = (text: string): string => {
  const trimmed = trimCellText(text);
  if (isHexWallText(trimmed)) return trimmed;
  return graphemes(trimmed).slice(0, MAX_TEXT_GRAPHEMES).join('');
};

export interface TruncatedCellText {
  readonly inline: string;
  readonly truncated: true;
  readonly detail: string;
}

export type CellTextParts =
  { readonly inline: string; readonly truncated: false } | TruncatedCellText;

const WHITESPACE_GRAPHEME = /^\s+$/u;
// Drawing looks up every visible cell in the same order each frame, so a cache smaller than the
// number of distinct texts would miss every time.
const splitCellTextCache = new BoundedCache<CellTextParts>(4096);

const computeSplitCellText = (text: string): CellTextParts => {
  const trimmed = trimCellText(text);
  if (trimmed === '' || boxGlyph(trimmed) != null || isHexWallText(trimmed)) {
    return { inline: trimmed, truncated: false };
  }
  const parts = leadingGraphemes(trimmed, MAX_INLINE_TEXT_GRAPHEMES + 1);
  const limit = Math.min(MAX_INLINE_TEXT_GRAPHEMES, parts.length - 1);
  for (let i = 1; i <= limit; i++) {
    if (WHITESPACE_GRAPHEME.test(parts[i]!)) {
      const inline = parts.slice(0, i).join('');
      const detail = trimmed.slice(inline.length).trimStart();
      return { inline, truncated: true, detail };
    }
  }
  if (parts.length <= MAX_INLINE_TEXT_GRAPHEMES) {
    return { inline: trimmed, truncated: false };
  }
  return {
    inline: parts.slice(0, MAX_INLINE_TEXT_GRAPHEMES).join(''),
    truncated: true,
    detail: trimmed,
  };
};

export const splitCellText = (text: string): CellTextParts =>
  splitCellTextCache.getOrCompute(text, () => computeSplitCellText(text));

export const normalizeBadge = (badge: string): string =>
  graphemes(badge.trim()).slice(0, MAX_BADGE_GRAPHEMES).join('');

const EMOJI_GRAPHEME =
  /^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\u{FE0F}|\p{Regional_Indicator}{2}|[#*0-9]\u{FE0F}?\u{20E3}|\p{Extended_Pictographic}.*\u{200D})/u;

const isEmojiGrapheme = (grapheme: string): boolean => EMOJI_GRAPHEME.test(grapheme);

const singleEmojiCache = new BoundedCache<boolean>(512);

export const isSingleEmoji = (text: string): boolean =>
  singleEmojiCache.getOrCompute(text, () => {
    const parts = graphemes(text);
    return parts.length === 1 && isEmojiGrapheme(parts[0]!);
  });

const SINGLE_LETTER = /^[A-Ya-y]$/;

export const nextBadge = (input: string): string | null => {
  const trimmed = input.trim();
  if (trimmed === '') return '1';
  let digitStart = trimmed.length;
  while (digitStart > 0) {
    const last = trimmed.charAt(digitStart - 1);
    if (last < '0' || last > '9') break;
    digitStart--;
  }
  if (digitStart < trimmed.length) {
    const prefix = trimmed.slice(0, digitStart);
    const digits = trimmed.slice(digitStart);
    const nextNumber = String(Number(digits) + 1).padStart(digits.length, '0');
    // Keep the number intact even if growing a digit reaches the badge limit.
    const maxPrefix = Math.max(0, MAX_BADGE_GRAPHEMES - nextNumber.length);
    return `${graphemes(prefix).slice(0, maxPrefix).join('')}${nextNumber}`;
  }
  if (SINGLE_LETTER.test(trimmed)) {
    return String.fromCharCode(trimmed.charCodeAt(0) + 1);
  }
  return null;
};
