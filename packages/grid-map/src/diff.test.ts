import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { addChanges, composeDiffs, emptyDiff } from './diff';
import { type Cell } from './model';

const text = (value: string): Cell => ({ text: value, badge: '', fg: null, bg: null });
const a = text('A');
const b = text('B');

describe('CellDiff', () => {
  test('keeps the first before and the last after of each cell', () => {
    const diff = addChanges(emptyDiff, [
      { layer: 'terrain', x: 0, y: 0, before: null, after: a },
      { layer: 'terrain', x: 0, y: 0, before: a, after: b },
    ]);
    assert.deepEqual(
      [...diff.values()],
      [{ layer: 'terrain', x: 0, y: 0, before: null, after: b }],
    );
  });

  test('drops cells that end as they began', () => {
    const painted = addChanges(emptyDiff, [
      { layer: 'terrain', x: 0, y: 0, before: null, after: a },
    ]);
    const undone = addChanges(emptyDiff, [
      { layer: 'terrain', x: 0, y: 0, before: a, after: null },
    ]);
    assert.equal(composeDiffs(painted, undone).size, 0);
    assert.equal(painted.size, 1, 'diffs are not changed in place');
  });
});
