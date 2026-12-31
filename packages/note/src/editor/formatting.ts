import {
  type ChangeSpec,
  EditorSelection,
  type EditorState,
  type Line,
  type SelectionRange,
  type StateCommand,
} from '@codemirror/state';
import type { Block } from '../blocks';
import type { Inline } from '../inline';
import type { Span } from '../span';
import { blockAt, inlineOf } from './noteBlocks';

export type NoteFormat =
  | 'Bold'
  | 'Italic'
  | 'Strikethrough'
  | 'Spoiler'
  | 'Code'
  | 'Link'
  | 'Heading1'
  | 'Heading2'
  | 'Heading3'
  | 'BulletList'
  | 'OrderedList'
  | 'Quote';

type InlineFormat = Extract<NoteFormat, 'Bold' | 'Italic' | 'Strikethrough' | 'Spoiler' | 'Code'>;
type LineFormat = Exclude<NoteFormat, InlineFormat | 'Link'>;
type TextStyle = Exclude<Inline['type'], 'Link'>;

const MARKS: Record<TextStyle, string> = {
  Strong: '**',
  Emphasis: '*',
  StrongEmphasis: '***',
  Strike: '~~',
  Spoiler: '||',
  Code: '`',
};

/** Styles do not nest, so each style and format gives one other style. */
const TOGGLED: Record<InlineFormat, Record<TextStyle | 'None', TextStyle | 'None'>> = {
  Bold: {
    None: 'Strong',
    Strong: 'None',
    Emphasis: 'StrongEmphasis',
    StrongEmphasis: 'Emphasis',
    Strike: 'Strong',
    Spoiler: 'Strong',
    Code: 'Strong',
  },
  Italic: {
    None: 'Emphasis',
    Strong: 'StrongEmphasis',
    Emphasis: 'None',
    StrongEmphasis: 'Strong',
    Strike: 'Emphasis',
    Spoiler: 'Emphasis',
    Code: 'Emphasis',
  },
  Strikethrough: {
    None: 'Strike',
    Strong: 'Strike',
    Emphasis: 'Strike',
    StrongEmphasis: 'Strike',
    Strike: 'None',
    Spoiler: 'Strike',
    Code: 'Strike',
  },
  Spoiler: {
    None: 'Spoiler',
    Strong: 'Spoiler',
    Emphasis: 'Spoiler',
    StrongEmphasis: 'Spoiler',
    Strike: 'Spoiler',
    Spoiler: 'None',
    Code: 'Spoiler',
  },
  Code: {
    None: 'Code',
    Strong: 'Code',
    Emphasis: 'Code',
    StrongEmphasis: 'Code',
    Strike: 'Code',
    Spoiler: 'Code',
    Code: 'None',
  },
};

const STYLES_WITH: Record<InlineFormat, readonly TextStyle[]> = {
  Bold: ['Strong', 'StrongEmphasis'],
  Italic: ['Emphasis', 'StrongEmphasis'],
  Strikethrough: ['Strike'],
  Spoiler: ['Spoiler'],
  Code: ['Code'],
};

type TextBlock = Exclude<Block, { type: 'CodeBlock' | 'Image' }>;

/** A line that can be formatted. A blank one is in no block. */
interface TextLine {
  readonly line: Line;
  readonly block: TextBlock | undefined;
  readonly content: Span;
}

const textLineOf = (state: EditorState, line: Line): TextLine | null => {
  const block = blockAt(state, line.from);
  if (block?.type === 'CodeBlock' || block?.type === 'Image') return null;
  return { line, block, content: block?.content ?? line };
};

type StyledText = Inline & { readonly type: TextStyle };

const isStyledText = (inline: Inline): inline is StyledText => inline.type !== 'Link';

const inlineAround = ({ doc }: EditorState, block: TextBlock | undefined, { from, to }: Span) =>
  block && inlineOf(doc, block).find((inline) => inline.from <= from && inline.to >= to);

/** The part of the selection on each line, since marks do not reach across lines. */
const selectedParts = (state: EditorState, range: SelectionRange) => {
  const parts: { block: TextBlock | undefined; from: number; to: number }[] = [];
  const last = state.doc.lineAt(range.to).number;
  for (let number = state.doc.lineAt(range.from).number; number <= last; number += 1) {
    const textLine = textLineOf(state, state.doc.line(number));
    if (textLine === null) continue;
    const { block, content } = textLine;
    const from = Math.max(range.from, content.from);
    const to = Math.max(from, Math.min(range.to, content.to));
    if (from < to || range.empty) parts.push({ block, from, to });
  }
  return parts;
};

const replaceMarks = ({ from, to, content }: Inline, opening: string, closing: string) => [
  { from, to: content.from, insert: opening },
  { from: content.to, to, insert: closing },
];

const markOf = (style: TextStyle | 'None'): string => (style === 'None' ? '' : MARKS[style]);

/** Changes text that is not inside of one style as a whole, but may contain or touch some. */
const toggleAcross = (
  state: EditorState,
  format: InlineFormat,
  { block, from, to }: { block: TextBlock | undefined } & Span,
) => {
  const { doc } = state;
  const styled = block
    ? inlineOf(doc, block)
        .filter(isStyledText)
        .filter((inline) => inline.from < to && inline.to > from)
    : [];
  const gaps = [from, ...styled.map((inline) => inline.to)].map((start, index) =>
    doc.sliceString(start, Math.max(start, styled[index]?.from ?? to)),
  );
  const isOn =
    styled.length > 0 &&
    styled.every(({ type }) => STYLES_WITH[format].includes(type)) &&
    gaps.every((gap) => gap.trim() === '');
  if (isOn) {
    return styled.flatMap((inline) => {
      const mark = markOf(TOGGLED[format][inline.type]);
      return replaceMarks(inline, mark, mark);
    });
  }
  // Marks inside of others would end them.
  const mark = markOf(TOGGLED[format].None);
  const wrapFrom = Math.min(from, styled[0]?.from ?? from);
  const wrapTo = Math.max(to, styled.at(-1)?.to ?? to);
  if (format === 'Strikethrough' && wrapFrom < wrapTo) {
    const trimmed = trimSpan(state, wrapFrom, wrapTo, true, true);
    if (trimmed === null) return [];
    return [
      { from: trimmed.from, insert: mark },
      ...styled.flatMap((inline) => replaceMarks(inline, '', '')),
      { from: trimmed.to, insert: mark },
    ];
  }
  return [
    { from: wrapFrom, insert: mark },
    ...styled.flatMap((inline) => replaceMarks(inline, '', '')),
    { from: wrapTo, insert: mark },
  ];
};

const trimSpan = (
  state: EditorState,
  from: number,
  to: number,
  trimStart: boolean,
  trimEnd: boolean,
): Span | null => {
  const text = state.doc.sliceString(from, to);
  const startOffset = trimStart ? text.length - text.trimStart().length : 0;
  const endOffset = trimEnd ? text.length - text.trimEnd().length : 0;
  const trimmedFrom = from + startOffset;
  const trimmedTo = to - endOffset;
  return trimmedFrom < trimmedTo ? { from: trimmedFrom, to: trimmedTo } : null;
};

/** Splits selections around links, since chat markup does not parse styles inside or across links. */
const inlineParts = (
  state: EditorState,
  range: SelectionRange,
): { block: TextBlock | undefined; from: number; to: number }[] => {
  const parts: { block: TextBlock | undefined; from: number; to: number }[] = [];
  for (const part of selectedParts(state, range)) {
    const links = part.block
      ? inlineOf(state.doc, part.block).filter((inline) => inline.type === 'Link')
      : [];
    if (range.empty) {
      if (!links.some((link) => link.from < part.from && part.from < link.to)) parts.push(part);
      continue;
    }
    const overlapping = links.filter((link) => link.from < part.to && link.to > part.from);
    if (overlapping.length === 0) {
      parts.push(part);
      continue;
    }
    let cursor = part.from;
    for (const link of overlapping) {
      if (cursor < link.from) {
        const segment = trimSpan(state, cursor, link.from, cursor > part.from, true);
        if (segment) parts.push({ block: part.block, ...segment });
      }
      cursor = Math.max(cursor, link.to);
    }
    if (cursor < part.to) {
      const segment = trimSpan(state, cursor, part.to, true, false);
      if (segment) parts.push({ block: part.block, ...segment });
    }
  }
  return parts;
};

const toggleInline =
  (format: InlineFormat): StateCommand =>
  ({ state, dispatch }) => {
    if (state.readOnly) return false;
    const transaction = state.changeByRange((range) => {
      const changes = inlineParts(state, range).flatMap(({ block, from, to }) => {
        const around = inlineAround(state, block, { from, to });
        if (around === undefined || !isStyledText(around)) {
          return toggleAcross(state, format, { block, from, to });
        }
        const mark = markOf(TOGGLED[format][around.type]);
        return replaceMarks(around, mark, mark);
      });
      const changeSet = state.changes(changes);
      if (range.empty) {
        const [opening] = changes;
        // New marks go to the caret itself, while those that are replaced are around some text.
        const isBetweenNewMarks = opening !== undefined && opening.from === changes.at(-1)?.from;
        const caret = isBetweenNewMarks
          ? opening.from + opening.insert.length
          : changeSet.mapPos(range.from, 1);
        return { changes: changeSet, range: EditorSelection.cursor(caret) };
      }
      const from = changeSet.mapPos(range.from, 1);
      const to = changeSet.mapPos(range.to, -1);
      const isForward = range.anchor === range.from;
      const selected = isForward
        ? EditorSelection.range(from, to)
        : EditorSelection.range(to, from);
      return { changes: changeSet, range: selected };
    });
    dispatch(state.update(transaction, { scrollIntoView: true, userEvent: 'input' }));
    return true;
  };

const toggleLink: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const [part, ...others] = selectedParts(state, main);
  if (state.readOnly || part === undefined || others.length > 0) return false;
  const { block, from, to } = part;
  const around = inlineAround(state, block, part);
  const update = (changes: ChangeSpec, selection?: SelectionRange) =>
    dispatch(state.update({ changes, selection, scrollIntoView: true, userEvent: 'input' }));

  if (around?.type === 'Link' && around.content.from > around.from) {
    update(replaceMarks(around, '', ''));
    return true;
  }
  const text = state.sliceDoc(from, to);
  const isUrl = /^https?:\/\/\S+$/.test(text);
  const caret = isUrl || text === '' ? from + 1 : to + 3;
  const insert = isUrl ? `[](${text})` : `[${text}]()`;
  update({ from, to, insert }, EditorSelection.cursor(caret));
  return true;
};

const lineFormatOf = (block: Block | undefined): LineFormat | null => {
  switch (block?.type) {
    case 'Heading':
      return `Heading${block.level}`;
    case 'ListItem':
      return block.ordered ? 'OrderedList' : 'BulletList';
    case 'Quote':
      return 'Quote';
    default:
      return null;
  }
};

const LINE_MARKS: Record<LineFormat, (index: number) => string> = {
  Heading1: () => '# ',
  Heading2: () => '## ',
  Heading3: () => '### ',
  BulletList: () => '- ',
  OrderedList: (index) => `${index + 1}. `,
  Quote: () => '> ',
};

const isHeading = (format: LineFormat): boolean => format.startsWith('Heading');

const toggleLines =
  (format: LineFormat): StateCommand =>
  ({ state, dispatch }) => {
    if (state.readOnly) return false;
    const { main } = state.selection;
    const first = state.doc.lineAt(main.from).number;
    const last = state.doc.lineAt(main.to).number;
    const lines: TextLine[] = [];
    for (let number = first; number <= last; number += 1) {
      const textLine = textLineOf(state, state.doc.line(number));
      if (textLine && (textLine.block || first === last)) lines.push(textLine);
    }
    if (lines.length === 0) return false;

    const isOn = lines.every(({ block }) => lineFormatOf(block) === format);
    const changes = lines.map(({ line, block, content }, index) => ({
      // The indentation of a list item stays, so that nested items do. Headings cannot have any.
      from:
        block?.type === 'ListItem' && !isOn && !isHeading(format) ? block.marker.from : line.from,
      to: content.from,
      insert: isOn ? '' : LINE_MARKS[format](index),
    }));
    const changeSet = state.changes(changes);
    dispatch(
      state.update({
        changes: changeSet,
        selection: state.selection.map(changeSet, 1),
        scrollIntoView: true,
        userEvent: 'input',
      }),
    );
    return true;
  };

/** Adds the format to the selected text or lines, or removes it. */
export const formatCommands: Record<NoteFormat, StateCommand> = {
  Bold: toggleInline('Bold'),
  Italic: toggleInline('Italic'),
  Strikethrough: toggleInline('Strikethrough'),
  Spoiler: toggleInline('Spoiler'),
  Code: toggleInline('Code'),
  Link: toggleLink,
  Heading1: toggleLines('Heading1'),
  Heading2: toggleLines('Heading2'),
  Heading3: toggleLines('Heading3'),
  BulletList: toggleLines('BulletList'),
  OrderedList: toggleLines('OrderedList'),
  Quote: toggleLines('Quote'),
};
