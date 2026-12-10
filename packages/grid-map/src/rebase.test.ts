import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { applyChanges } from './command';
import { type Cell, createGridMap } from './model';
import { rebase } from './rebase';

const cell = (partial: Partial<Cell>): Cell => ({
  text: '',
  badge: '',
  fg: null,
  bg: null,
  ...partial,
});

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
    const result = rebase(remote, [
      {
        kind: 'paint',
        changes: [
          { layer: 'terrain', x: 0, y: 0, before: null, after: a },
          { layer: 'terrain', x: 1, y: 0, before: null, after: b },
          { layer: 'terrain', x: 2, y: 0, before: null, after: a },
        ],
      },
    ]);
    assert.equal(result.overwritten, 1);
    assert.deepEqual(result.commands, [
      {
        kind: 'paint',
        changes: [
          { layer: 'terrain', x: 0, y: 0, before: null, after: a },
          { layer: 'terrain', x: 2, y: 0, before: c, after: a },
        ],
      },
    ]);
    assert.deepEqual(result.map.layers[0]!.cells, { '0,0': a, '1,0': b, '2,0': a });
  });

  test('drops changes to missing layers or cells', () => {
    const remote = createGridMap(1, 1);
    const result = rebase(remote, [
      {
        kind: 'paint',
        changes: [
          { layer: 'gone', x: 0, y: 0, before: null, after: a },
          { layer: 'terrain', x: 5, y: 0, before: null, after: a },
        ],
      },
    ]);
    assert.equal(result.map, remote);
    assert.deepEqual(result.commands, []);
  });

  test('leaves remote edits where pending changes cancel each other out', () => {
    const base = createGridMap(2, 1);
    const remote = applyChanges(base, [{ layer: 'terrain', x: 0, y: 0, before: a, after: c }]);
    const remaining = { layer: 'terrain', x: 1, y: 0, before: null, after: b };
    const result = rebase(remote, [
      {
        kind: 'paint',
        changes: [{ layer: 'terrain', x: 0, y: 0, before: a, after: b }, remaining],
      },
      { kind: 'paint', changes: [{ layer: 'terrain', x: 0, y: 0, before: b, after: a }] },
    ]);

    assert.equal(result.overwritten, 0);
    assert.deepEqual(result.commands, [{ kind: 'paint', changes: [remaining] }]);
    assert.deepEqual(result.map.layers[0]!.cells, { '0,0': c, '1,0': b });
  });
});
