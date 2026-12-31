import { BoundedCache } from './boundedCache';
import { boxGlyph } from './boxDrawing';
import { type Facing, extractLineFacing, facingToken, isFacingValidForGrid } from './facing';
import { type GridKind } from './geometry';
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

const takeGraphemes = (text: string, count: number): string =>
  count <= 0 ? '' : leadingGraphemes(text, count).join('');

/** The server refuses JSON with lone surrogates. */
export const toWellFormedUtf16 = (text: string): string =>
  // With the `u` flag, only a surrogate outside of a pair matches.
  text.replace(/\p{Surrogate}/gu, '\uFFFD');

export const sliceSafeUtf16 = (text: string, max: number): string => {
  const wellFormed = toWellFormedUtf16(text);
  if (wellFormed.length <= max) return wellFormed;
  const last = wellFormed.charCodeAt(max - 1);
  const end = last >= 0xd800 && last <= 0xdbff ? max - 1 : max;
  return wellFormed.slice(0, end);
};

const normalizeNewlines = (text: string): string => toWellFormedUtf16(text).replace(/\r\n?/g, '\n');

const trimCellText = (text: string): string => normalizeNewlines(text).trim();

export const isWallText = (text: string): boolean => {
  const trimmed = trimCellText(text);
  return trimmed !== '' && (boxGlyph(trimmed) != null || isHexWallText(trimmed));
};

const splitFirstLine = (text: string): { firstLine: string; rest: string | null } => {
  const newline = text.indexOf('\n');
  return newline < 0
    ? { firstLine: text, rest: null }
    : { firstLine: text.slice(0, newline), rest: text.slice(newline + 1) };
};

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
  readonly facing: Facing | null;
}

export type CellTextParts =
  | { readonly inline: string; readonly truncated: false; readonly facing: Facing | null }
  | TruncatedCellText;

const WHITESPACE_GRAPHEME = /^\s+$/u;
// Drawing looks up every visible cell in the same order each frame, so a cache smaller than the
// number of distinct texts would miss every time.
const splitCellTextCaches: Readonly<Record<GridKind, BoundedCache<CellTextParts>>> = {
  square: new BoundedCache<CellTextParts>(4096),
  hex: new BoundedCache<CellTextParts>(4096),
  'flat-hex': new BoundedCache<CellTextParts>(4096),
};

const computeSplitCellText = (text: string, grid: GridKind): CellTextParts => {
  const trimmed = trimCellText(text);
  if (trimmed === '' || isWallText(trimmed)) {
    return { inline: trimmed, truncated: false, facing: null };
  }
  const { firstLine, rest } = splitFirstLine(trimmed);
  const { head, facing } = extractLineFacing(firstLine, grid);
  if (facing != null && head === '') {
    if (rest == null) return { inline: '', truncated: false, facing };
    return { inline: '', truncated: true, detail: rest.trimStart(), facing };
  }
  const content = facing == null ? trimmed : rest == null ? head : `${head}\n${rest}`;
  const parts = leadingGraphemes(content, MAX_INLINE_TEXT_GRAPHEMES + 1);
  const limit = Math.min(MAX_INLINE_TEXT_GRAPHEMES, parts.length - 1);
  for (let i = 1; i <= limit; i++) {
    if (WHITESPACE_GRAPHEME.test(parts[i]!)) {
      const inline = parts.slice(0, i).join('');
      const detail = content.slice(inline.length).trimStart();
      return { inline, truncated: true, detail, facing };
    }
  }
  if (parts.length <= MAX_INLINE_TEXT_GRAPHEMES) {
    return { inline: content, truncated: false, facing };
  }
  return {
    inline: parts.slice(0, MAX_INLINE_TEXT_GRAPHEMES).join(''),
    truncated: true,
    detail: content,
    facing,
  };
};

export const splitCellText = (text: string, grid: GridKind): CellTextParts =>
  splitCellTextCaches[grid].getOrCompute(text, () => computeSplitCellText(text, grid));

export const normalizeBadge = (badge: string): string =>
  graphemes(toWellFormedUtf16(badge).trim()).slice(0, MAX_BADGE_GRAPHEMES).join('');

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

/**
 * Text editors leave out the facing token, which the map shows as a mark, unless nothing else
 * would stand on the map; then the token is the text that is edited.
 */
export const editsFacingAsText = (text: string, grid: GridKind): boolean =>
  splitCellText(text, grid).inline === '';

const FACING_SUFFIX_GRAPHEMES = ' [↑]'.length;

export const setCellFacing = (text: string, facing: Facing | null, grid: GridKind): string => {
  const normalized = normalizeNewlines(text);
  if (isWallText(normalized)) return text;
  if (facing != null && !isFacingValidForGrid(grid, facing)) return text;

  const { firstLine, rest } = splitFirstLine(normalized);
  const head = extractLineFacing(firstLine, grid).head.trimEnd();

  if (facing == null) {
    if (rest == null) return head;
    return head === '' ? rest.replace(/^\n+/, '') : `${head}\n${rest}`;
  }

  const token = facingToken(facing);
  // Keep the token within MAX_TEXT_GRAPHEMES so `normalizeText` never slices it.
  const keptHead = takeGraphemes(head, MAX_TEXT_GRAPHEMES - FACING_SUFFIX_GRAPHEMES).trimEnd();
  const nextFirstLine = keptHead === '' ? token : `${keptHead} ${token}`;
  if (rest == null) return nextFirstLine;
  const restBudget = MAX_TEXT_GRAPHEMES - graphemes(nextFirstLine).length - '\n'.length;
  const keptRest = takeGraphemes(rest, restBudget).trimEnd();
  return keptRest === '' ? nextFirstLine : `${nextFirstLine}\n${keptRest}`;
};

export const isPureFacingText = (text: string, grid: GridKind): Facing | null => {
  const parts = splitCellText(text, grid);
  return parts.inline === '' && !parts.truncated ? parts.facing : null;
};
