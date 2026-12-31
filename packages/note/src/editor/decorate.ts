import type { Text } from '@codemirror/state';
import { Decoration, type DecorationSet } from '@codemirror/view';
import type { Block, HeadingLevel, ListItem } from '../blocks';
import type { Inline } from '../inline';
import type { Span } from '../span';
import { BulletWidget, OpenLinkWidget } from './markWidgets';
import { inlineOf } from './noteBlocks';

export interface DecorateOptions {
  /** Marks elsewhere are hidden. */
  readonly touched: readonly Span[];
  readonly showsAllMarks: boolean;
  /** Whether links open with a plain click. */
  readonly readOnly: boolean;
  /** Spoilers (`from:to`) already revealed while reading. */
  readonly revealedSpoilers?: ReadonlySet<string>;
}

const HIDDEN = Decoration.replace({});
const VISIBLE_MARK = Decoration.mark({ class: 'note-mark' });

const HEADING_LINES: Record<HeadingLevel, Decoration> = {
  1: Decoration.line({ class: 'note-heading note-heading-1' }),
  2: Decoration.line({ class: 'note-heading note-heading-2' }),
  3: Decoration.line({ class: 'note-heading note-heading-3' }),
};
const QUOTE_LINE = Decoration.line({ class: 'note-quote' });
const HIDDEN_IMAGE_LINE = Decoration.line({ class: 'note-hidden-image' });
const CODE_CONTENT_LINE = Decoration.line({ class: 'note-code-block' });
const CODE_FIRST_LINE = Decoration.line({ class: 'note-code-block note-code-block-first' });
const CODE_LAST_LINE = Decoration.line({ class: 'note-code-block note-code-block-last' });

const INLINE_CONTENT: Record<Exclude<Inline['type'], 'Link' | 'Spoiler'>, Decoration> = {
  Strong: Decoration.mark({ class: 'note-strong' }),
  Emphasis: Decoration.mark({ class: 'note-emphasis' }),
  StrongEmphasis: Decoration.mark({ class: 'note-strong note-emphasis' }),
  Strike: Decoration.mark({ class: 'note-strike' }),
  Code: Decoration.mark({ class: 'note-code' }),
};
const SPOILER_EDITING = Decoration.mark({ class: 'note-spoiler-editing' });
const SPOILER_REVEALED = Decoration.mark({ class: 'note-spoiler-revealed' });
const LINK_CLASS = 'note-link';

const LIST_STEP_EM = 1.5;
/** As wide as the padding, so that nothing moves when the marker changes and wrapped lines align. */
const LIST_MARKER = Decoration.mark({
  class: 'note-list-marker',
  // Otherwise a bullet at its start would be placed before it.
  inclusiveStart: true,
});

const decorateListMarker = ({ from, depth, marker, ordered, content }: ListItem, raw: boolean) => {
  const width = `${(depth + 1) * LIST_STEP_EM}em`;
  const line = Decoration.line({
    class: 'note-list-item',
    attributes: { style: `--note-list-gutter: ${width}` },
  });
  const decorations = [line.range(from), LIST_MARKER.range(from, content.from)];
  if (!ordered && !raw) {
    const bullet = Decoration.replace({ widget: new BulletWidget(depth) });
    decorations.push(bullet.range(marker.from, marker.to));
  }
  return decorations;
};

const decorateMarks = ({ from, to, content }: Span & { content: Span }, visible: boolean) =>
  [
    { from, to: content.from },
    { from: content.to, to },
  ]
    .filter((mark) => mark.to > mark.from)
    .map((mark) => (visible ? VISIBLE_MARK : HIDDEN).range(mark.from, mark.to));

/** While editing, a click on the text moves the caret, so there is an icon to click instead. */
const decorateLink = ({ to, content, href }: Inline & { type: 'Link' }, readOnly: boolean) => {
  if (readOnly) {
    const link = Decoration.mark({
      tagName: 'a',
      class: LINK_CLASS,
      attributes: { href, target: '_blank', rel: 'noreferrer' },
    });
    return [link.range(content.from, content.to)];
  }
  const link = Decoration.mark({ class: LINK_CLASS, attributes: { 'data-href': href } });
  const opener = Decoration.widget({ widget: new OpenLinkWidget(href), side: -1 });
  return [link.range(content.from, content.to), opener.range(to)];
};

const decorateSpoiler = (
  { from, to, content }: Span & { readonly content: Span },
  readOnly: boolean,
  revealedSpoilers: ReadonlySet<string> | undefined,
) => {
  if (!readOnly) return [SPOILER_EDITING.range(content.from, content.to)];
  const key = `${from}:${to}`;
  if (revealedSpoilers?.has(key)) return [SPOILER_REVEALED.range(content.from, content.to)];
  const hidden = Decoration.mark({
    class: 'note-spoiler-hidden',
    attributes: { 'data-spoiler': key, role: 'button', tabindex: '0' },
  });
  return [hidden.range(content.from, content.to)];
};

const decorateInline = (
  inline: Inline,
  showsMarks: boolean,
  readOnly: boolean,
  revealedSpoilers: ReadonlySet<string> | undefined,
) => [
  ...decorateMarks(inline, showsMarks),
  ...(inline.type === 'Link'
    ? decorateLink(inline, readOnly)
    : inline.type === 'Spoiler'
      ? decorateSpoiler(inline, readOnly, revealedSpoilers)
      : [INLINE_CONTENT[inline.type].range(inline.content.from, inline.content.to)]),
];

const decorateCodeLines = (doc: Text, block: Span & { content: Span }, visible: Span) => {
  const first = doc.lineAt(block.from).number;
  const last = doc.lineAt(block.to).number;
  const start = doc.lineAt(Math.max(block.from, visible.from)).number;
  const end = doc.lineAt(Math.min(block.to, visible.to)).number;
  if (start > end) return [];
  return Array.from({ length: end - start + 1 }, (_, index) => {
    const number = start + index;
    const line =
      number === first ? CODE_FIRST_LINE : number === last ? CODE_LAST_LINE : CODE_CONTENT_LINE;
    return line.range(doc.line(number).from);
  });
};

const decorateBlock = (doc: Text, block: Block, visible: Span, options: DecorateOptions) => {
  if (block.to < visible.from || block.from > visible.to) return [];
  const { touched, showsAllMarks, readOnly, revealedSpoilers } = options;
  const isTouched = touched.some(({ from, to }) => from <= block.to && to >= block.from);
  const showsMarks = isTouched || showsAllMarks;

  // Showing its source moves no text under a finger, so it can stay hidden even among other marks.
  if (block.type === 'Image') {
    return isTouched
      ? [VISIBLE_MARK.range(block.from, block.to)]
      : [HIDDEN_IMAGE_LINE.range(block.from), HIDDEN.range(block.from, block.to)];
  }
  if (block.type === 'CodeBlock') {
    const { from, to, content } = block;
    // Line breaks cannot be hidden along with the fences.
    const lines = { from, to, content: { from: content.from - 1, to: doc.lineAt(to).from } };
    return [...decorateCodeLines(doc, block, visible), ...decorateMarks(lines, showsMarks)];
  }

  const inline = inlineOf(doc, block).flatMap((it) =>
    decorateInline(it, showsMarks, readOnly, revealedSpoilers),
  );
  switch (block.type) {
    case 'Heading':
      return [
        HEADING_LINES[block.level].range(block.from),
        ...decorateMarks(block, showsMarks),
        ...inline,
      ];
    case 'Quote':
      return [QUOTE_LINE.range(block.from), ...decorateMarks(block, showsMarks), ...inline];
    case 'ListItem':
      return [...decorateListMarker(block, isTouched), ...inline];
    case 'Paragraph':
      return inline;
  }
};

/** Styles blocks. Only the lines of code that are in `visible` are. */
export const decorate = (
  doc: Text,
  blocks: readonly Block[],
  visible: Span,
  options: DecorateOptions,
): DecorationSet =>
  Decoration.set(
    blocks.flatMap((block) => decorateBlock(doc, block, visible, options)),
    true,
  );
