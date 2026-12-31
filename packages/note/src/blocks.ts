import { type NoteImage, parseImageLine } from './image';
import type { Span } from './span';

export type HeadingLevel = 1 | 2 | 3;

export interface ListItem extends Span {
  readonly type: 'ListItem';
  readonly ordered: boolean;
  /** How many items it is nested in. */
  readonly depth: number;
  /** Such as `-` or `1.`, between the indentation and the content. */
  readonly marker: Span;
  readonly content: Span;
}

/**
 * Every block is one line, except for code. What is outside of `content` are the marks.
 * The content of code is plain text, and that of the others has inline markup.
 */
export type Block =
  | (Span & { readonly type: 'Heading'; readonly level: HeadingLevel; readonly content: Span })
  | ListItem
  | (Span & { readonly type: 'Quote'; readonly content: Span })
  | (Span & { readonly type: 'CodeBlock'; readonly content: Span })
  | (Span & { readonly type: 'Paragraph'; readonly content: Span })
  | (Span & { readonly type: 'Image'; readonly image: NoteImage });

const HEADING = /^(#{1,3})[ \t]+/;
const LIST_ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+/;
const QUOTE = /^[ \t]*>[ \t]?/;
const OPENING_FENCE = /^[ \t]*```[^`]*$/;
const CLOSING_FENCE = /^[ \t]*```[ \t]*$/;

const parseLine = (line: string, from: number, listIndents: number[]): Block => {
  const to = from + line.length;
  const after = (mark: string): Span => ({ from: from + mark.length, to });

  const listItem = LIST_ITEM.exec(line);
  if (listItem) {
    const [mark, { length: indent } = '', { length } = ''] = listItem;
    while (indent <= (listIndents.at(-1) ?? -1)) listIndents.pop();
    const depth = listIndents.length;
    listIndents.push(indent);
    const marker = { from: from + indent, to: from + indent + length };
    const ordered = length > 1;
    return { type: 'ListItem', from, to, ordered, depth, marker, content: after(mark) };
  }
  listIndents.length = 0;

  const heading = HEADING.exec(line);
  if (heading) {
    const [mark, { length } = ''] = heading;
    return { type: 'Heading', from, to, level: length as HeadingLevel, content: after(mark) };
  }
  const quote = QUOTE.exec(line);
  if (quote) return { type: 'Quote', from, to, content: after(quote[0]) };
  const image = parseImageLine(line);
  if (image) return { type: 'Image', from, to, image };
  return { type: 'Paragraph', from, to, content: { from, to } };
};

/** Blank lines outside of code are in no block. */
export const parseBlocks = (source: string): Block[] => {
  const lines = source.split('\n');
  const blocks: Block[] = [];
  const listIndents: number[] = [];
  let lastFence = lines.length - 1;
  while (lastFence >= 0 && !CLOSING_FENCE.test(lines[lastFence]!)) lastFence -= 1;
  let from = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (index < lastFence && OPENING_FENCE.test(line)) {
      const start = from;
      const contentStart = from + line.length + 1;
      do {
        from += lines[index]!.length + 1;
        index += 1;
      } while (!CLOSING_FENCE.test(lines[index]!));
      const to = from + lines[index]!.length;
      const content = { from: contentStart, to: Math.max(contentStart, from - 1) };
      blocks.push({ type: 'CodeBlock', from: start, to, content });
      listIndents.length = 0;
      from = to + 1;
      continue;
    }
    if (line.trim() !== '') blocks.push(parseLine(line, from, listIndents));
    from += line.length + 1;
  }
  return blocks;
};

/** The server chooses the same one with `cover_asset` in `crates/server/src/documents/note.rs`. */
export const findCoverImage = (source: string): NoteImage | null =>
  parseBlocks(source).find((block) => block.type === 'Image')?.image ?? null;
