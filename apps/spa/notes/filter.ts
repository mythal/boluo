import type { DocumentListItem } from '@boluo/api';
import { lastModified } from '../documents/metadata';
import { normalizeName } from '../names/normalize';

export interface NoteFilter {
  readonly query: string;
  readonly tag: string | null;
  readonly includesArchived: boolean;
}

export const filterNotes = (
  notes: readonly DocumentListItem[],
  { query, tag, includesArchived }: NoteFilter,
): DocumentListItem[] => {
  const normalizedQuery = normalizeName(query);
  return notes
    .filter(
      (note) =>
        (includesArchived || note.archivedAt == null) &&
        (tag == null || note.tags.includes(tag)) &&
        [note.title, ...note.tags, ...note.keywords].some((text) =>
          normalizeName(text).includes(normalizedQuery),
        ),
    )
    .sort((a, b) => Date.parse(lastModified(b)) - Date.parse(lastModified(a)));
};

export const collectTags = (notes: readonly DocumentListItem[]): string[] =>
  [...new Set(notes.flatMap(({ tags }) => tags))].sort((a, b) => a.localeCompare(b));
