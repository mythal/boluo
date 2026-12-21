import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { type CellChange, applyChanges } from './command';
import { addChanges, emptyDiff } from './diff';
import { type Cell, createGridMap } from './model';
import { rebase, rebaseLayerOps } from './rebase';

const cell = (partial: Partial<Cell>): Cell => ({
  text: '',
  badge: '',
  fg: null,
  bg: null,
  ...partial,
});

const diffOf = (...changes: CellChange[]) => addChanges(emptyDiff, changes);

describe('rebase', () => {
  const a = cell({ text: 'A' });
  const b = cell({ text: 'B' });
  const c = cell({ text: 'C' });

  test('applies, skips, and overwrites changes', () => {
    const base = createGridMap(3, 1);
    const remote = applyChanges(base, [
      { layer: 'terrain', x: 1, y: 0, before: null, after: b },
      { layer: 'terrain', x: 2, y: 0, before: null, after: c },
    ]);
    const result = rebase(
      remote,
      diffOf(
        { layer: 'terrain', x: 0, y: 0, before: null, after: a },
        { layer: 'terrain', x: 1, y: 0, before: null, after: b },
        { layer: 'terrain', x: 2, y: 0, before: null, after: a },
      ),
    );
    assert.equal(result.overwritten, 1);
    assert.deepEqual(
      [...result.diff.values()],
      [
        { layer: 'terrain', x: 0, y: 0, before: null, after: a },
        { layer: 'terrain', x: 2, y: 0, before: c, after: a },
      ],
    );
    assert.deepEqual(result.map.layers[0]!.cells, { '0,0': a, '1,0': b, '2,0': a });
  });

  test('drops changes to missing layers or cells', () => {
    const remote = createGridMap(1, 1);
    const result = rebase(
      remote,
      diffOf(
        { layer: 'gone', x: 0, y: 0, before: null, after: a },
        { layer: 'terrain', x: 5, y: 0, before: null, after: a },
      ),
    );
    assert.equal(result.map, remote);
    assert.equal(result.diff.size, 0);
  });

  test('a default layer change lands on a remote map unless it already holds', () => {
    const base = createGridMap(1, 1);
    const op = { type: 'setDefault', before: 'creature', after: 'object' } as const;
    const remote = { ...base, defaultLayer: 'terrain' };
    const rebased = rebaseLayerOps(remote, [op]);
    assert.equal(rebased.map.defaultLayer, 'object');
    assert.deepEqual(rebased.ops, [{ type: 'setDefault', before: 'terrain', after: 'object' }]);
    assert.deepEqual(rebaseLayerOps({ ...base, defaultLayer: 'object' }, [op]).ops, []);
  });
});
