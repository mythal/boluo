import type { DocumentListItem } from '@boluo/api';

export const makeDocument = (overrides: Partial<DocumentListItem> = {}): DocumentListItem => ({
  id: 'document',
  spaceId: 'space',
  kind: 'NOTE',
  title: 'Title',
  tags: [],
  keywords: [],
  creatorId: 'creator',
  accessPolicy: 'PUBLIC',
  accessChannelId: null,
  version: 'v1',
  archivedAt: null,
  created: '2026-01-01T00:00:00Z',
  modified: '2026-01-01T00:00:00Z',
  contentModified: '2026-01-01T00:00:00Z',
  summary: { kind: 'NOTE', coverMediaId: null },
  ...overrides,
});
