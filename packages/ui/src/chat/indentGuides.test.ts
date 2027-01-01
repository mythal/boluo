import assert from 'node:assert/strict';
import test from 'node:test';
import { clampMessageIndent, computeIndentGuides } from './indentGuides';

test('returns no guides for unindented or invalid values', () => {
  assert.deepEqual(computeIndentGuides(0, 0, 1), []);
  assert.equal(clampMessageIndent(undefined), 0);
  assert.equal(clampMessageIndent(-2), 0);
  assert.equal(clampMessageIndent(9), 4);
});

const guidesInSequence = (indents: number[], row: number) =>
  computeIndentGuides(indents[row]!, indents[row - 1] ?? null, indents[row + 1] ?? null);

test('connects through top to parent and draws closing hook at branch end', () => {
  const indents = [0, 1, 1, 0];
  assert.deepEqual(guidesInSequence(indents, 1), [
    { level: 0, isInner: true, connectTop: true, connectBottom: true },
  ]);
  assert.deepEqual(guidesInSequence(indents, 2), [
    { level: 0, isInner: true, connectTop: true, connectBottom: false },
  ]);
});

test('tracks outer continuation guides independently across multi-level branches', () => {
  assert.deepEqual(guidesInSequence([0, 1, 2, 1, 0], 2), [
    { level: 0, isInner: false, connectTop: true, connectBottom: true },
    { level: 1, isInner: true, connectTop: true, connectBottom: false },
  ]);
});

test('handles skipped levels without connecting missing ancestor tops', () => {
  assert.deepEqual(guidesInSequence([0, 3, 1, 0], 1), [
    { level: 0, isInner: false, connectTop: true, connectBottom: true },
    { level: 1, isInner: false, connectTop: false, connectBottom: false },
    { level: 2, isInner: true, connectTop: false, connectBottom: false },
  ]);
});

test('does not connect beyond the first and last message', () => {
  assert.deepEqual(guidesInSequence([2, 2], 0), [
    { level: 0, isInner: false, connectTop: false, connectBottom: true },
    { level: 1, isInner: true, connectTop: false, connectBottom: true },
  ]);
  assert.deepEqual(guidesInSequence([2, 2], 1), [
    { level: 0, isInner: false, connectTop: true, connectBottom: false },
    { level: 1, isInner: true, connectTop: true, connectBottom: false },
  ]);
});
