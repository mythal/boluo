import type { DocumentListItem, DocumentMetadata } from '@boluo/api';

// Keep these limits and normalizations aligned with the server's Document validators.
export const DOCUMENT_TITLE_MAX_LENGTH = 200;
export const DOCUMENT_LABEL_MAX_LENGTH = 60;
export const DOCUMENT_LABEL_MAX_COUNT = 64;
export const VERSION_NAME_MAX_LENGTH = 100;

export const characterCount = (text: string): number => Array.from(text).length;

export const normalizeTag = (tag: string): string => tag.trim().normalize('NFC');

export const normalizeKeyword = (keyword: string): string =>
  keyword.trim().toLowerCase().normalize('NFC');

export type LabelChange =
  | { readonly type: 'Add'; readonly label: string }
  | { readonly type: 'Remove'; readonly label: string };

/** Returns the same array if there is nothing to change. */
export const changeLabels = (
  labels: readonly string[],
  { type, label }: LabelChange,
): readonly string[] => {
  if (labels.includes(label) === (type === 'Add')) return labels;
  return type === 'Add' ? [...labels, label] : labels.filter((existing) => existing !== label);
};

/** Responses may arrive out of order. The version is a UUIDv7, so the newer one is greater. */
export const mergeDocument = (
  documents: readonly DocumentListItem[],
  updated: DocumentMetadata,
): DocumentListItem[] =>
  documents.map((document) =>
    document.id === updated.id && updated.version > document.version
      ? { ...document, ...updated }
      : document,
  );

export const lastModified = (document: { modified: string; contentModified: string }): string =>
  Date.parse(document.modified) > Date.parse(document.contentModified)
    ? document.modified
    : document.contentModified;
