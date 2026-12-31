import assert from 'node:assert/strict';
import test from 'node:test';
import { makeDocument } from '../test-helpers/documents';
import { collectTags, filterNotes, type NoteFilter } from './filter';

const castle = makeDocument({
  id: 'castle',
  title: 'Silver Castle',
  tags: ['Place'],
  keywords: ['银月城'],
  modified: '2026-01-03T00:00:00Z',
});
const lord = makeDocument({
  id: 'lord',
  title: 'The Lord',
  tags: ['Person', 'Place'],
  contentModified: '2026-01-04T00:00:00Z',
});
const old = makeDocument({ id: 'old', title: 'Old', archivedAt: '2026-01-02T00:00:00Z' });

const filter = (overrides: Partial<NoteFilter>) =>
  filterNotes([old, castle, lord], {
    query: '',
    tag: null,
    includesArchived: false,
    ...overrides,
  }).map(({ id }) => id);

test('lists what was modified last first, whether metadata or content', () => {
  assert.deepEqual(filter({}), ['lord', 'castle']);
});

test('shows archived notes on request', () => {
  assert.deepEqual(filter({ includesArchived: true }), ['lord', 'castle', 'old']);
});

test('searches titles, tags and keywords', () => {
  assert.deepEqual(filter({ query: ' silver ' }), ['castle']);
  assert.deepEqual(filter({ query: 'person' }), ['lord']);
  assert.deepEqual(filter({ query: '银月' }), ['castle']);
  assert.deepEqual(filter({ query: 'old' }), []);
});

test('filters by tag', () => {
  assert.deepEqual(filter({ tag: 'Place' }), ['lord', 'castle']);
  assert.deepEqual(filter({ tag: 'Person', query: 'castle' }), []);
});

test('collects each tag once', () => {
  assert.deepEqual(collectTags([castle, lord, old]), ['Person', 'Place']);
});
