import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { type CellChange, type Command, applyChanges, applyCommand } from './command';
import { emptyHistory, execute, redo, undo } from './history';
import { type Cell, createGridMap, findLayer, getCell } from './model';
import {
  createLayerCommand,
  removeLayerCommand,
  reorderLayerCommand,
  updateLayerCommand,
} from './operations';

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

  test('undo and redo restore deleted layers with their cells and layer order', () => {
    let edited = execute(base, emptyHistory, paint(change(0, null, 'A')));
    const removed = removeLayerCommand(edited.map, 'terrain')!;
    edited = execute(edited.map, edited.history, removed);
    assert.equal(findLayer(edited.map, 'terrain'), undefined);

    const undone = undo(edited.map, edited.history)!;
    assert.equal(undone.map.layers[0]!.id, 'terrain');
    assert.equal(cellText(undone.map, 0), 'A');

    const redone = redo(undone.map, undone.history)!;
    assert.equal(findLayer(redone.map, 'terrain'), undefined);

    const added = createLayerCommand(redone.map, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Notes' },
    })!;
    let withDraft = execute(redone.map, redone.history, added.command);
    withDraft = execute(
      withDraft.map,
      withDraft.history,
      reorderLayerCommand(withDraft.map, added.layerId, 0)!,
    );
    assert.equal(withDraft.map.layers[0]!.id, added.layerId);
    const orderUndone = undo(withDraft.map, withDraft.history)!;
    assert.equal(orderUndone.map.layers.at(-1)!.id, added.layerId);
  });

  test('undo skips removing an added layer once others have edited it', () => {
    const added = createLayerCommand(base, {
      kind: 'normal',
      name: { kind: 'custom', text: 'Props' },
    })!;
    const created = execute(base, emptyHistory, added.command);

    const cleanUndo = undo(created.map, created.history)!;
    assert.equal(findLayer(cleanUndo.map, added.layerId), undefined);

    const withRemoteCell = applyChanges(created.map, [
      { layer: added.layerId, x: 0, y: 0, before: null, after: text('X') },
    ]);
    const blockedByCell = undo(withRemoteCell, created.history)!;
    assert.equal(blockedByCell.command, null);
    assert.equal(getCell(blockedByCell.map, added.layerId, 0, 0)?.text, 'X');

    const renamed = applyCommand(
      created.map,
      updateLayerCommand(created.map, added.layerId, { description: 'Keep me' })!,
    );
    const blockedByMeta = undo(renamed, created.history)!;
    assert.equal(blockedByMeta.command, null);
    assert.equal(findLayer(blockedByMeta.map, added.layerId)?.description, 'Keep me');
  });

  test('undo of a layer metadata edit keeps concurrent edits to other fields', () => {
    const added = createLayerCommand(base, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Ambush' },
    })!;
    const withDraft = execute(base, emptyHistory, added.command);
    const edited = execute(
      withDraft.map,
      withDraft.history,
      updateLayerCommand(withDraft.map, added.layerId, { description: 'Notes' })!,
    );

    const published = applyCommand(
      edited.map,
      updateLayerCommand(edited.map, added.layerId, { kind: 'normal' })!,
    );
    const undone = undo(published, edited.history)!;
    assert.ok(undone.command);
    const layer = findLayer(undone.map, added.layerId)!;
    assert.equal(layer.description, '');
    assert.equal(layer.kind, 'normal');
  });

  test('undo skips reordering a layer when its position has changed since', () => {
    const moved = execute(base, emptyHistory, reorderLayerCommand(base, 'terrain', 1)!);
    assert.deepEqual(
      moved.map.layers.map((l) => l.id),
      ['object', 'terrain', 'creature'],
    );

    const remote = applyCommand(moved.map, reorderLayerCommand(moved.map, 'terrain', 2)!);
    const undone = undo(remote, moved.history)!;
    assert.equal(undone.command, null);
    assert.deepEqual(
      undone.map.layers.map((l) => l.id),
      ['object', 'creature', 'terrain'],
    );
  });
});
