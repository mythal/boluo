import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { type CellChange, type Command, applyChanges } from './command';
import { emptyHistory, execute, redo, undo } from './history';
import { type Cell, createGridMap, getCell } from './model';

const text = (value: string): Cell => ({ text: value, badge: '', fg: null, bg: null });
const change = (x: number, before: string | null, after: string | null): CellChange => ({
  layer: 'terrain',
  x,
  y: 0,
  before: before == null ? null : text(before),
  after: after == null ? null : text(after),
});
const paint = (...changes: CellChange[]): Command => ({ kind: 'paint', changes });
const cellText = (map: ReturnType<typeof createGridMap>, x: number) =>
  getCell(map, 'terrain', x, 0)?.text ?? null;

describe('history', () => {
  const base = createGridMap(3, 1);

  test('undo skips cells others changed since, and redo restores only what it undid', () => {
    const edited = execute(base, emptyHistory, paint(change(0, null, 'A'), change(1, null, 'B')));
    const remote = applyChanges(edited.map, [change(0, 'A', 'R')]);

    const undone = undo(remote, edited.history)!;
    assert.equal(cellText(undone.map, 0), 'R');
    assert.equal(cellText(undone.map, 1), null);
    assert.deepEqual(undone.command, paint(change(1, 'B', null)));

    const redone = redo(undone.map, undone.history)!;
    assert.deepEqual(redone.command, paint(change(1, null, 'B')));
    assert.equal(cellText(redone.map, 0), 'R');
    assert.equal(cellText(redone.map, 1), 'B');
  });

  test('undo drops entries whose cells all changed and undoes the one before', () => {
    let edited = execute(base, emptyHistory, paint(change(0, null, 'A')));
    edited = execute(edited.map, edited.history, paint(change(1, null, 'B')));
    const remote = applyChanges(edited.map, [change(1, 'B', 'R')]);

    const undone = undo(remote, edited.history)!;
    assert.deepEqual(undone.command, paint(change(0, 'A', null)));
    assert.equal(cellText(undone.map, 1), 'R');
    assert.equal(undone.history.past.length, 0);
    assert.equal(undone.history.future.length, 1);
  });

  test('undo leaves the map alone once every entry is dropped', () => {
    const edited = execute(base, emptyHistory, paint(change(0, null, 'A')));
    const remote = applyChanges(edited.map, [change(0, 'A', 'R')]);
    const undone = undo(remote, edited.history)!;
    assert.equal(undone.command, null);
    assert.equal(undone.map, remote);
    assert.deepEqual(undone.history, emptyHistory);
  });

  test('undo skips changes to layers that no longer exist', () => {
    const edited = execute(base, emptyHistory, paint(change(0, null, 'A')));
    const remote = {
      ...edited.map,
      layers: edited.map.layers.filter(({ id }) => id !== 'terrain'),
    };
    assert.equal(undo(remote, edited.history)!.command, null);
  });
});
