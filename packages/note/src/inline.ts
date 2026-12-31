import type { Entity } from '@boluo/api';
import { parseMarkup } from '@boluo/interpreter';
import type { Span } from './span';

/** What is outside of `content` are the marks. */
export type Inline = Span & { readonly content: Span } & (
    | { readonly type: 'Strong' | 'Emphasis' | 'StrongEmphasis' | 'Code' }
    | { readonly type: 'Link'; readonly href: string }
  );

const isScript = (href: string): boolean => {
  try {
    return new URL(href).protocol === 'javascript:';
  } catch {
    return false;
  }
};

const toInline = (source: string, entity: Entity, offset: number): Inline | null => {
  const toSpan = ({ start, len }: { start: number; len: number }): Span => ({
    from: offset + start,
    to: offset + start + len,
  });
  switch (entity.type) {
    case 'Strong':
    case 'Emphasis':
    case 'StrongEmphasis':
    case 'Code':
      return { type: entity.type, ...toSpan(entity), content: toSpan(entity.child) };
    case 'CodeBlock': {
      if (entity.child.len === 0) return null;
      const content = toSpan(entity.child);
      // Chat's CodeBlock eats trailing whitespace; inline marks must stop at the closing fence.
      return { type: 'Code', from: offset + entity.start, to: content.to + 3, content };
    }
    case 'Link': {
      const { href: written } = entity;
      const href =
        typeof written === 'string'
          ? written
          : source.slice(written.start, written.start + written.len);
      if (isScript(href)) return null;
      return { type: 'Link', ...toSpan(entity), content: toSpan(entity.child), href };
    }
    default:
      return null;
  }
};

/** Finds the markup in a line the way chat does. Its offsets are moved by `offset`. */
export const parseInline = (line: string, offset = 0): Inline[] =>
  parseMarkup(line).flatMap((entity) => toInline(line, entity, offset) ?? []);
