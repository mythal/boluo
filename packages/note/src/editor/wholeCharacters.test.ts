import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ChangeSet, Text } from '@codemirror/state';
import { changeWholeCharacters } from './wholeCharacters';

const change = (doc: string, from: number, to: number, insert: string) => {
  const before = Text.of([doc]);
  const changes = ChangeSet.of({ from, to, insert }, before.length);
  const after = changes.apply(before);
  const whole = changeWholeCharacters(changes, before, after);
  assert.equal(whole.apply(before).toString(), after.toString());
  return whole.toJSON() as unknown;
};

test('replaces whole surrogate pairs', () => {
  assert.deepEqual(change('四😀五', 2, 3, '\ude01'), [1, [2, '😁'], 1], 'other second half');
  assert.deepEqual(
    change('四😀五', 1, 2, '\ud83c'),
    [1, [2, '\ud83c\ude00'], 1],
    'other first half',
  );
  assert.deepEqual(change('😀', 1, 1, '\ude01\ud83d'), [[2, '😁😀']], 'one before another');
  assert.deepEqual(change('😀😁', 1, 3, ''), [[4, '😁']], 'one of two');
});

test('leaves other changes as they are', () => {
  assert.deepEqual(change('四😀五', 3, 3, '六'), [3, [0, '六'], 1]);
  assert.deepEqual(change('四😀五', 1, 3, ''), [1, [2], 1]);
});
