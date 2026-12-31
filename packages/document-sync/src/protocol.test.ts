import assert from 'node:assert/strict';
import test from 'node:test';
import { isContiguous } from './protocol';

const updates = (...seqs: number[]) =>
  seqs.map((seq) => ({
    seq,
    submissionId: `s${seq}`,
    authorId: null,
    format: 1,
    payload: new Uint8Array(),
  }));

test('updates are contiguous only without a gap at the start, middle or end', () => {
  assert.equal(isContiguous(3, updates(4, 5, 6), 6), true);
  assert.equal(isContiguous(3, [], 3), true);
  assert.equal(isContiguous(3, updates(5, 6), 6), false);
  assert.equal(isContiguous(3, updates(4, 6), 6), false);
  assert.equal(isContiguous(3, updates(4, 5), 6), false);
  assert.equal(isContiguous(3, updates(5, 4), 5), false);
  assert.equal(isContiguous(3, [], 2), false);
});
