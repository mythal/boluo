import { isHexWallText } from './hexWall';

export const MAX_TEXT_GRAPHEMES = 4;
export const MAX_BADGE_GRAPHEMES = 4;

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export const graphemes = (text: string): string[] =>
  Array.from(segmenter.segment(text), ({ segment }) => segment);

export const normalizeText = (text: string): string => {
  const trimmed = text.trim();
  if (isHexWallText(trimmed)) return trimmed;
  return graphemes(trimmed).slice(0, MAX_TEXT_GRAPHEMES).join('');
};

export const normalizeBadge = (badge: string): string =>
  graphemes(badge.trim()).slice(0, MAX_BADGE_GRAPHEMES).join('');

const EMOJI_GRAPHEME =
  /^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\u{FE0F}|\p{Regional_Indicator}{2}|[#*0-9]\u{FE0F}?\u{20E3}|\p{Extended_Pictographic}.*\u{200D})/u;

const isEmojiGrapheme = (grapheme: string): boolean => EMOJI_GRAPHEME.test(grapheme);

export const isSingleEmoji = (text: string): boolean => {
  const parts = graphemes(text);
  return parts.length === 1 && isEmojiGrapheme(parts[0]!);
};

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
