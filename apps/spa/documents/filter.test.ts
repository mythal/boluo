import type { DocumentListItem } from '@boluo/api';
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { collectTags, matchesDocumentFilter } from './filter';

const mapDoc = (overrides: Partial<DocumentListItem> = {}): DocumentListItem => ({
  id: 'doc-1',
  spaceId: 'space-1',
  kind: 'GRID_MAP',
  creatorId: 'user-1',
  title: 'River Crossing',
  keywords: ['bridge', 'toll'],
  tags: ['encounter', 'act-1'],
  accessPolicy: 'PUBLIC',
  accessChannelId: null,
  created: '2026-01-01T00:00:00Z',
  modified: '2026-01-01T00:00:00Z',
  contentModified: '2026-01-01T00:00:00Z',
  archivedAt: null,
  version: '1',
  summary: { kind: 'GRID_MAP', map: { grid: 'square', width: 20, height: 15 } },
  ...overrides,
});

describe('matchesDocumentFilter', () => {
  test('matches title, tag, and keyword queries and respects archive/tag filters', () => {
    const doc = mapDoc();
    assert.equal(
      matchesDocumentFilter(doc, { query: 'river', tag: null, includesArchived: false }),
      true,
    );
    assert.equal(
      matchesDocumentFilter(doc, { query: 'BRIDGE', tag: null, includesArchived: false }),
      true,
    );
    assert.equal(
      matchesDocumentFilter(doc, { query: 'act-1', tag: 'encounter', includesArchived: false }),
      true,
    );
    assert.equal(
      matchesDocumentFilter(doc, { query: '', tag: 'dungeon', includesArchived: false }),
      false,
    );

    const archived = mapDoc({ archivedAt: '2026-02-01T00:00:00Z' });
    assert.equal(
      matchesDocumentFilter(archived, { query: '', tag: null, includesArchived: false }),
      false,
    );
    assert.equal(
      matchesDocumentFilter(archived, { query: '', tag: null, includesArchived: true }),
      true,
    );
  });

  test('collectTags deduplicates and sorts tags', () => {
    assert.deepEqual(
      collectTags([mapDoc({ tags: ['b', 'a'] }), mapDoc({ id: 'doc-2', tags: ['a', 'c'] })]),
      ['a', 'b', 'c'],
    );
  });
});
