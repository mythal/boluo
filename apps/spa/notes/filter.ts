import type { DocumentListItem } from '@boluo/api';
import { type DocumentFilter, matchesDocumentFilter } from '../documents/filter';
import { lastModified } from '../documents/metadata';

export const filterNotes = (
  notes: readonly DocumentListItem[],
  filter: DocumentFilter,
): DocumentListItem[] =>
  notes
    .filter((note) => matchesDocumentFilter(note, filter))
    .sort((a, b) => Date.parse(lastModified(b)) - Date.parse(lastModified(a)));
