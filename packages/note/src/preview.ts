import { isHighSurrogate } from '@boluo/utils/string';
import { type HeadingLevel, parseBlocks } from './blocks';
import type { NoteImage } from './image';
import { parseInline } from './inline';

export const DEFAULT_PREVIEW_CHARS = 500;

const SOFT_OVERFLOW_RATIO = 1.15;
const MIN_BEFORE_STOP_RATIO = 0.6;
const SENTENCE_CUT_MIN_RATIO = 0.6;
const CLAUSE_CUT_MIN_RATIO = 0.75;
const IMAGE_PLACEHOLDER_COST = 24;
const MAX_CODE_BLOCK_LINES = 12;
const TEASER_MAX_CHARS = 140;
const TEASER_CODE_LINES = 2;

export type PreviewInline = { readonly offset: number } & (
  | { readonly type: 'Text'; readonly text: string }
  | {
      readonly type: 'Strong' | 'Emphasis' | 'StrongEmphasis' | 'Strike' | 'Spoiler' | 'Code';
      readonly text: string;
    }
  | { readonly type: 'Link'; readonly text: string; readonly href: string }
);

export type PreviewBlock = { readonly offset: number } & (
  | {
      readonly type: 'Heading';
      readonly level: HeadingLevel;
      readonly content: readonly PreviewInline[];
    }
  | {
      readonly type: 'ListItem';
      readonly ordered: boolean;
      readonly depth: number;
      readonly marker: string;
      readonly content: readonly PreviewInline[];
    }
  | { readonly type: 'Quote'; readonly content: readonly PreviewInline[] }
  | { readonly type: 'CodeBlock'; readonly code: string }
  | { readonly type: 'Paragraph'; readonly content: readonly PreviewInline[] }
  | { readonly type: 'Image'; readonly image: NoteImage }
);

export interface NotePreview {
  readonly firstImage: NoteImage | null;
  readonly blocks: readonly PreviewBlock[];
  readonly truncated: boolean;
  /** The start of the next skipped block, shown faded to hint that more content follows. */
  readonly teaser: PreviewBlock | null;
}

const tokenizeInline = (line: string): PreviewInline[] => {
  const inline = parseInline(line);
  const segments: PreviewInline[] = [];
  let cursor = 0;
  for (const item of inline) {
    if (item.from > cursor) {
      segments.push({ type: 'Text', offset: cursor, text: line.slice(cursor, item.from) });
    }
    const text = line.slice(item.content.from, item.content.to);
    if (item.type === 'Link') {
      segments.push({ type: 'Link', offset: item.from, text, href: item.href });
    } else {
      segments.push({ type: item.type, offset: item.from, text });
    }
    cursor = item.to;
  }
  if (cursor < line.length) {
    segments.push({ type: 'Text', offset: cursor, text: line.slice(cursor) });
  }
  return segments;
};

const inlineLength = (segments: readonly PreviewInline[]): number =>
  segments.reduce((sum, segment) => sum + segment.text.length, 0);

const safeLimit = (text: string, limit: number): number => {
  if (limit <= 0) return 0;
  if (limit >= text.length) return text.length;
  return isHighSurrogate(text.charCodeAt(limit - 1)) ? limit - 1 : limit;
};

const CJK_SENTENCE_END = /[。！？；]/;
const ASCII_SENTENCE_END = /[.!?]/;
const AFTER_ASCII_SENTENCE = /[\s"'”’)\]」』）]/;
const CJK_CLAUSE_END = /[，、：））」』》]/;
const ASCII_CLAUSE_END = /[,;:]/;

interface CutPoint {
  readonly segIndex: number;
  readonly charOffset: number;
}

const isBreakableSegment = (segment: PreviewInline): boolean =>
  segment.type !== 'Link' && segment.type !== 'Code' && segment.type !== 'Spoiler';

const sliceSegmentsAt = (
  segments: readonly PreviewInline[],
  { segIndex, charOffset }: CutPoint,
): PreviewInline[] => {
  const result = segments.slice(0, segIndex);
  const seg = segments[segIndex]!;
  const cut = seg.text.slice(0, charOffset).trimEnd();
  if (cut !== '') result.push({ ...seg, text: cut });
  return trimTrailingSpace(result);
};

const trimTrailingSpace = (segments: PreviewInline[]): PreviewInline[] => {
  while (segments.length > 0) {
    const last = segments.at(-1)!;
    if (last.type !== 'Text') break;
    const trimmed = last.text.trimEnd();
    if (trimmed === '') {
      segments.pop();
      continue;
    }
    if (trimmed !== last.text) {
      segments[segments.length - 1] = { type: 'Text', offset: last.offset, text: trimmed };
    }
    break;
  }
  return segments;
};

const trimInlineSegments = (
  segments: readonly PreviewInline[],
  maxChars: number,
): PreviewInline[] => {
  const minSentence = Math.max(1, Math.floor(maxChars * SENTENCE_CUT_MIN_RATIO));
  const minClause = Math.max(1, Math.floor(maxChars * CLAUSE_CUT_MIN_RATIO));

  let lastSentence: CutPoint | null = null;
  let lastClause: CutPoint | null = null;
  let used = 0;

  const scanBreakpoints = (segIndex: number, text: string, limit: number, baseOffset: number) => {
    const nextSegFirst = segments[segIndex + 1]?.text[0];
    for (let i = 0; i < limit; i += 1) {
      const ch = text[i]!;
      const endOffset = i + 1;
      const totalAfter = baseOffset + endOffset;
      const nextChar = endOffset < text.length ? text[endOffset] : nextSegFirst;

      if (totalAfter >= minSentence) {
        if (CJK_SENTENCE_END.test(ch)) {
          lastSentence = { segIndex, charOffset: endOffset };
        } else if (
          ASCII_SENTENCE_END.test(ch) &&
          (nextChar === undefined || AFTER_ASCII_SENTENCE.test(nextChar))
        ) {
          lastSentence = { segIndex, charOffset: endOffset };
        }
      }

      if (totalAfter >= minClause) {
        if (CJK_CLAUSE_END.test(ch)) {
          lastClause = { segIndex, charOffset: endOffset };
        } else if (ASCII_CLAUSE_END.test(ch) && nextChar !== undefined && /\s/.test(nextChar)) {
          lastClause = { segIndex, charOffset: endOffset };
        } else if (/\s/.test(ch) && baseOffset + i >= minClause) {
          lastClause = { segIndex, charOffset: i };
        }
      }
    }
  };

  for (let segIndex = 0; segIndex < segments.length; segIndex += 1) {
    const segment = segments[segIndex]!;
    if (used + segment.text.length <= maxChars) {
      if (isBreakableSegment(segment)) {
        scanBreakpoints(segIndex, segment.text, segment.text.length, used);
      }
      used += segment.text.length;
      continue;
    }

    const budget = safeLimit(segment.text, maxChars - used);
    if (isBreakableSegment(segment)) {
      scanBreakpoints(segIndex, segment.text, budget, used);
    }

    if (lastSentence !== null) return sliceSegmentsAt(segments, lastSentence);
    if (lastClause !== null) return sliceSegmentsAt(segments, lastClause);

    if (!isBreakableSegment(segment) && used >= Math.min(60, Math.floor(maxChars * 0.5))) {
      return trimTrailingSpace(segments.slice(0, segIndex));
    }

    return sliceSegmentsAt(segments, { segIndex, charOffset: budget });
  }

  return trimTrailingSpace([...segments]);
};

const trimCodeBlock = (code: string, maxChars: number, maxLines = MAX_CODE_BLOCK_LINES): string => {
  const kept: string[] = [];
  let used = 0;
  for (const line of code.split('\n')) {
    const newline = kept.length > 0 ? 1 : 0;
    if (kept.length >= maxLines || used + newline + line.length > maxChars) {
      return kept.length === 0 ? line.slice(0, safeLimit(line, maxChars)) : kept.join('\n');
    }
    kept.push(line);
    used += newline + line.length;
  }
  return code;
};

type ParsedBlock = ReturnType<typeof parseBlocks>[number];
type ParsedTextBlock = Exclude<ParsedBlock, { type: 'Image' | 'CodeBlock' }>;

const toTextBlock = (
  source: string,
  block: ParsedTextBlock,
  content: readonly PreviewInline[],
): PreviewBlock => {
  switch (block.type) {
    case 'Heading':
      return { type: 'Heading', offset: block.from, level: block.level, content };
    case 'ListItem':
      return {
        type: 'ListItem',
        offset: block.from,
        ordered: block.ordered,
        depth: block.depth,
        marker: source.slice(block.marker.from, block.marker.to),
        content,
      };
    case 'Quote':
      return { type: 'Quote', offset: block.from, content };
    case 'Paragraph':
      return { type: 'Paragraph', offset: block.from, content };
  }
};

const toPreviewBlock = (
  source: string,
  block: ParsedBlock,
  maxChars: number,
  maxCodeLines = MAX_CODE_BLOCK_LINES,
): PreviewBlock => {
  if (block.type === 'Image') {
    return { type: 'Image', offset: block.from, image: block.image };
  }
  if (block.type === 'CodeBlock') {
    const code = source.slice(block.content.from, block.content.to);
    return {
      type: 'CodeBlock',
      offset: block.from,
      code: trimCodeBlock(code, maxChars, maxCodeLines),
    };
  }
  const line = source.slice(block.content.from, block.content.to);
  const content = tokenizeInline(line);
  const trimmed =
    inlineLength(content) <= maxChars ? content : trimInlineSegments(content, maxChars);
  return toTextBlock(source, block, trimmed);
};

/**
 * Builds a structured preview around `maxChars` visible characters, preferring complete paragraphs
 * and lifting the first image within the preview for side-by-side display.
 */
export const extractNotePreview = (
  source: string,
  maxChars = DEFAULT_PREVIEW_CHARS,
): NotePreview => {
  const rawBlocks = parseBlocks(source);
  const softMax = Math.round(maxChars * SOFT_OVERFLOW_RATIO);
  const minBeforeStop = Math.round(maxChars * MIN_BEFORE_STOP_RATIO);

  let firstImage: NoteImage | null = null;
  let firstImageAtBlocksLen = -1;
  const blocks: PreviewBlock[] = [];
  const blockRawIndices: number[] = [];
  let usedChars = 0;
  let truncated = false;
  let nextSkippedIndex: number | null = null;

  for (let i = 0; i < rawBlocks.length; i += 1) {
    const block = rawBlocks[i]!;

    if (block.type === 'Image') {
      if (firstImage === null) {
        if (usedChars >= maxChars) {
          truncated = true;
          nextSkippedIndex = i;
          break;
        }
        firstImage = block.image;
        firstImageAtBlocksLen = blocks.length;
        continue;
      }
      if (usedChars >= maxChars || usedChars + IMAGE_PLACEHOLDER_COST > softMax) {
        truncated = true;
        nextSkippedIndex = i;
        break;
      }
      blocks.push({ type: 'Image', offset: block.from, image: block.image });
      blockRawIndices.push(i);
      usedChars += IMAGE_PLACEHOLDER_COST;
      continue;
    }

    if (usedChars >= maxChars) {
      truncated = true;
      nextSkippedIndex = i;
      break;
    }

    if (block.type === 'CodeBlock') {
      const code = source.slice(block.content.from, block.content.to);
      const lineCount = code.split('\n').length;
      if (lineCount <= MAX_CODE_BLOCK_LINES && usedChars + code.length <= softMax) {
        blocks.push({ type: 'CodeBlock', offset: block.from, code });
        blockRawIndices.push(i);
        usedChars += code.length;
        continue;
      }
      if (usedChars >= minBeforeStop) {
        truncated = true;
        nextSkippedIndex = i;
        break;
      }
      const trimmed = trimCodeBlock(code, Math.max(1, maxChars - usedChars));
      blocks.push({ type: 'CodeBlock', offset: block.from, code: trimmed });
      blockRawIndices.push(i);
      truncated = true;
      break;
    }

    const line = source.slice(block.content.from, block.content.to);
    const content = tokenizeInline(line);
    const length = inlineLength(content);

    if (usedChars + length <= softMax) {
      blocks.push(toTextBlock(source, block, content));
      blockRawIndices.push(i);
      usedChars += length;
      continue;
    }

    if (usedChars >= minBeforeStop) {
      truncated = true;
      nextSkippedIndex = i;
      break;
    }

    const trimmed = trimInlineSegments(content, Math.max(1, maxChars - usedChars));
    if (trimmed.length > 0) {
      blocks.push(toTextBlock(source, block, trimmed));
      blockRawIndices.push(i);
    }
    truncated = true;
    break;
  }

  if (truncated && blocks.some((block) => block.type !== 'Heading')) {
    while (blocks.length > 0 && blocks.at(-1)?.type === 'Heading') {
      blocks.pop();
      const poppedIndex = blockRawIndices.pop();
      if (poppedIndex !== undefined) nextSkippedIndex = poppedIndex;
    }
    if (firstImage !== null && blocks.length < firstImageAtBlocksLen) {
      firstImage = null;
    }
  }

  const nextBlock = nextSkippedIndex !== null ? rawBlocks[nextSkippedIndex] : undefined;
  const teaser =
    truncated && nextBlock !== undefined
      ? toPreviewBlock(source, nextBlock, TEASER_MAX_CHARS, TEASER_CODE_LINES)
      : null;

  return { firstImage, blocks, truncated, teaser };
};
