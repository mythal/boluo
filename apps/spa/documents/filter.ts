import type { DocumentListItem } from '@boluo/api';
import { normalizeName } from '../names/normalize';

export interface DocumentFilter {
  readonly query: string;
  readonly tag: string | null;
  readonly includesArchived: boolean;
}

export const matchesDocumentFilter = (
  document: DocumentListItem,
  { query, tag, includesArchived }: DocumentFilter,
): boolean => {
  if (!includesArchived && document.archivedAt != null) return false;
  if (tag != null && !document.tags.includes(tag)) return false;
  const normalizedQuery = normalizeName(query);
  if (normalizedQuery === '') return true;
  return [document.title, ...document.tags, ...document.keywords].some((text) =>
    normalizeName(text).includes(normalizedQuery),
  );
};

export const collectTags = (documents: readonly DocumentListItem[]): string[] =>
  [...new Set(documents.flatMap(({ tags }) => tags))].sort((a, b) => a.localeCompare(b));
