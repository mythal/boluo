import type { Span } from '@boluo/api';
import { type FC, Fragment, type ReactNode } from 'react';

/** Highlights do not overlap and are sorted by where they start in the source. */
export interface TextHighlight extends Span {
  readonly render: (text: string) => ReactNode;
}

export interface HighlightableProps {
  /** Of the whole source. The ones outside of this entity are ignored. */
  highlights?: readonly TextHighlight[];
}

export const HighlightedText: FC<HighlightableProps & { source: string; span: Span }> = ({
  source,
  span,
  highlights = [],
}) => {
  const spanEnd = span.start + span.len;
  const nodes: ReactNode[] = [];
  let position = span.start;
  for (const { start, len, render } of highlights) {
    if (start < span.start || start + len > spanEnd) continue;
    nodes.push(
      source.substring(position, start),
      <Fragment key={start}>{render(source.substring(start, start + len))}</Fragment>,
    );
    position = start + len;
  }
  nodes.push(source.substring(position, spanEnd));
  return nodes;
};
