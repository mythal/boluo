import assert from 'node:assert/strict';
import test from 'node:test';
import { makeDocument } from '../test-helpers/documents';
import { changeLabels, mergeDocument, normalizeKeyword, normalizeTag } from './metadata';

test('normalizes like the server', () => {
  assert.equal(normalizeKeyword(' CAFE\u0301 '), 'caf\u00e9');
  assert.equal(normalizeTag(' Cafe\u0301 '), 'Caf\u00e9');
});

test('label changes keep what others did', () => {
  assert.deepEqual(changeLabels(['theirs'], { type: 'Add', label: 'mine' }), ['theirs', 'mine']);
  assert.deepEqual(changeLabels(['a', 'theirs'], { type: 'Remove', label: 'a' }), ['theirs']);
});

test('returns the same array when nothing changes', () => {
  const labels = ['a'];
  assert.equal(changeLabels(labels, { type: 'Add', label: 'a' }), labels);
  assert.equal(changeLabels(labels, { type: 'Remove', label: 'b' }), labels);
});

test('a late response does not replace newer metadata', () => {
  const current = makeDocument({ version: 'v2', keywords: ['a', 'b'] });
  const older = makeDocument({ version: 'v1', keywords: ['a'] });
  const newer = makeDocument({ version: 'v3', keywords: ['b'] });
  const other = makeDocument({ id: 'other' });
  assert.deepEqual(mergeDocument([other, current], older), [other, current]);
  assert.deepEqual(mergeDocument([other, current], newer), [other, newer]);
});
