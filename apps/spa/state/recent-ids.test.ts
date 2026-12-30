import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeRecentIds, recordRecentIds, sortByRecentUse } from './recent-ids';

test('records use in most-recent-first order', () => {
  const afterFirstUse = recordRecentIds([], ['id-a']);
  const afterSecondUse = recordRecentIds(afterFirstUse, ['id-b']);
  const afterThirdUse = recordRecentIds(afterSecondUse, ['id-a']);

  assert.deepEqual(afterThirdUse, ['id-a', 'id-b']);
});

test('ids used in one message keep the order they are written in', () => {
  assert.deepEqual(recordRecentIds(['old', 'second'], ['first', 'second']), [
    'first',
    'second',
    'old',
  ]);
});

test('normalizes stored ids', () => {
  assert.deepEqual(normalizeRecentIds(['id-a', '', null, 'id-a']), ['id-a']);
  assert.deepEqual(normalizeRecentIds({}), []);
});

test('recently used items come first, and the others keep their order', () => {
  const listed = ['a', 'b', 'c', 'd'].map((key) => ({ key }));
  assert.deepEqual(
    sortByRecentUse(listed, ['c', 'removed', 'b']).map(({ key }) => key),
    ['c', 'b', 'a', 'd'],
  );
});
