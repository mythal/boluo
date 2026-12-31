import { type ChangeSpec, EditorSelection, type StateCommand } from '@codemirror/state';
import type { Block, ListItem } from '../blocks';
import { blockAt, blocksTouching, noteBlocks } from './noteBlocks';

const INDENT = '  ';

const nextMarker = (marker: string): string =>
  marker.replace(/^\d+/, (number) => String(Number(number) + 1));

/** Enter in a list or a quote goes on with it, or ends it from an empty line. */
export const continueLine: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection;
  if (state.readOnly || ranges.length > 1) return false;
  const block = blockAt(state, main.from);
  if (block?.type !== 'ListItem' && block?.type !== 'Quote') return false;
  const { from, to, content } = block;
  if (main.from < content.from || main.to > to) return false;

  const isEmpty = state.sliceDoc(content.from, to).trim() === '';
  const mark =
    block.type === 'Quote'
      ? state.sliceDoc(from, content.from)
      : state.sliceDoc(from, block.marker.from) +
        nextMarker(state.sliceDoc(block.marker.from, block.marker.to)) +
        ' ';
  const changes = isEmpty
    ? { from, to }
    : { from: main.from, to: main.to, insert: state.toText(`\n${mark}`) };
  const caret = isEmpty ? from : main.from + 1 + mark.length;
  dispatch(
    state.update({
      changes,
      selection: EditorSelection.cursor(caret),
      scrollIntoView: true,
      userEvent: 'input',
    }),
  );
  return true;
};

const itemWithNested = (blocks: readonly Block[], start: number, item: ListItem): ListItem[] => {
  const items = [item];
  for (let index = start + 1; ; index += 1) {
    const next = blocks[index];
    if (next?.type !== 'ListItem' || next.depth <= item.depth) return items;
    items.push(next);
  }
};

interface ListContext {
  readonly above: ListItem | undefined;
  readonly parent: ListItem | undefined;
}

type MoveItem = (item: ListItem, context: ListContext) => (it: ListItem) => ChangeSpec | null;

const moveListItems =
  (move: MoveItem): StateCommand =>
  ({ state, dispatch }) => {
    if (state.readOnly) return false;
    const blocks = state.field(noteBlocks);
    const selected = new Set(
      state.selection.ranges
        .flatMap((range) => blocksTouching(state, range))
        .filter(({ type }) => type === 'ListItem'),
    );
    if (selected.size === 0) return false;
    const changes: ChangeSpec[] = [];
    let above: ListItem | undefined;
    const ancestors: ListItem[] = [];
    for (let index = 0; index < blocks.length;) {
      const block = blocks[index]!;
      if (block.type !== 'ListItem') {
        above = undefined;
        ancestors.length = 0;
        index += 1;
        continue;
      }
      while (ancestors.length > 0 && ancestors.at(-1)!.depth >= block.depth) {
        ancestors.pop();
      }
      const isSelected = selected.has(block);
      const items = isSelected ? itemWithNested(blocks, index, block) : [block];
      if (isSelected) {
        const changeFor = move(block, { above, parent: ancestors.at(-1) });
        for (const it of items) {
          const change = changeFor(it);
          if (change !== null) changes.push(change);
        }
      }
      ancestors.push(block);
      above = items.at(-1);
      index += items.length;
    }
    if (changes.length > 0) {
      dispatch(state.update({ changes, scrollIntoView: true, userEvent: 'input.indent' }));
    }
    return true;
  };

const indentOf = ({ from, marker }: ListItem): number => marker.from - from;

/** An item can only be one level deeper than the one above. */
export const indentListItems = moveListItems((item, { above }) => {
  const shouldIndent = above != null && above.depth >= item.depth;
  return shouldIndent ? ({ from }) => ({ from, insert: INDENT }) : () => null;
});

export const outdentListItems = moveListItems((item, { parent }) => {
  const removed = indentOf(item) - (parent ? indentOf(parent) : 0);
  if (removed <= 0) return () => null;
  return (it) => {
    const count = Math.min(removed, indentOf(it));
    return count > 0 ? { from: it.from, to: it.from + count } : null;
  };
});
