import { type EditorState, StateField, type Text } from '@codemirror/state';
import { type Block, parseBlocks } from '../blocks';
import { type Inline, parseInline } from '../inline';
import type { Span } from '../span';

export const noteBlocks = StateField.define<readonly Block[]>({
  create: (state) => parseBlocks(state.sliceDoc()),
  update: (blocks, transaction) =>
    transaction.docChanged ? parseBlocks(transaction.state.sliceDoc()) : blocks,
});

const firstBlockEndingAfter = (blocks: readonly Block[], offset: number): number => {
  let low = 0;
  let high = blocks.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (blocks[middle]!.to < offset) low = middle + 1;
    else high = middle;
  }
  return low;
};

export const blocksTouching = (state: EditorState, { from, to }: Span): readonly Block[] => {
  const blocks = state.field(noteBlocks);
  const start = firstBlockEndingAfter(blocks, from);
  let end = start;
  while (end < blocks.length && blocks[end]!.from <= to) end += 1;
  return blocks.slice(start, end);
};

export const blockAt = (state: EditorState, offset: number): Block | undefined =>
  blocksTouching(state, { from: offset, to: offset })[0];

const inlineCache = new WeakMap<Block, readonly Inline[]>();

/** The markup in a block, which has to be from this document. */
export const inlineOf = (doc: Text, block: Block & { content: Span }): readonly Inline[] => {
  const cached = inlineCache.get(block);
  if (cached) return cached;
  const { from, to } = block.content;
  const inline = parseInline(doc.sliceString(from, to), from);
  inlineCache.set(block, inline);
  return inline;
};
