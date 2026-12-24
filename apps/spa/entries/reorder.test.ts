import assert from 'node:assert/strict';
import test from 'node:test';
import type { EntryComponentMatch } from '@boluo/api';
import { planEntryMove } from './reorder';

const makeEntry = (id: string, pos: number): EntryComponentMatch =>
  ({ id, pos, posP: pos, posQ: 1 }) as unknown as EntryComponentMatch;

const entries = [makeEntry('first', 1), makeEntry('second', 2), makeEntry('third', 3)];

test('plans moves in both directions and reassigns the existing positions', () => {
  const toEnd = planEntryMove(entries, 'first', 'third');
  assert.equal(toEnd?.activeEntry.id, 'first');
  assert.equal(toEnd?.beforeEntryId, null);
  assert.deepEqual(
    toEnd?.optimisticEntries.map(({ id, pos }) => [id, pos]),
    [
      ['second', 1],
      ['third', 2],
      ['first', 3],
    ],
  );

  const toStart = planEntryMove(entries, 'third', 'first');
  assert.equal(toStart?.beforeEntryId, 'first');
  assert.deepEqual(
    toStart?.optimisticEntries.map(({ id }) => id),
    ['third', 'first', 'second'],
  );
});

test('returns null for no-op moves and missing entries', () => {
  assert.equal(planEntryMove(entries, 'first', 'first'), null);
  assert.equal(planEntryMove(entries, 'missing', 'second'), null);
  assert.equal(planEntryMove(entries, 'first', 'missing'), null);
});
