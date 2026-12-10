import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { type Command, applyCommand, invertCommand } from './command';
import { type Cell, createGridMap, getCell } from './model';
import { GridMapSync } from './sync';

const text = (value: string): Cell => ({ text: value, badge: '', fg: null, bg: null });

const paint = (x: number, value: string): Command => ({
  kind: 'paint',
  changes: [{ layer: 'terrain', x, y: 0, before: null, after: text(value) }],
});

const base = createGridMap(4, 1);
const v1 = '0001';
const v2 = '0002';
const v3 = '0003';

describe('GridMapSync', () => {
  test('saves pending commands and keeps ones made during the save', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    sync.apply(paint(0, 'A'));
    const request = sync.startSave()!;
    assert.equal(request.expectedVersion, v1);
    assert.equal(sync.startSave(), null);
    sync.apply(paint(1, 'B'));
    sync.saveSucceeded(v2);
    assert.equal(sync.hasUnsaved, true);
    const next = sync.startSave()!;
    assert.equal(next.expectedVersion, v2);
    assert.equal(getCell(next.map, 'terrain', 1, 0)?.text, 'B');
  });

  test('a stale update cannot roll back the map or the next save version', () => {
    const latest = applyCommand(base, paint(0, 'A'));
    const sync = new GridMapSync({ version: v2, map: latest });
    sync.receive({ version: v1, map: base });
    sync.apply(paint(1, 'B'));

    const request = sync.startSave()!;
    assert.equal(request.expectedVersion, v2);
    assert.equal(getCell(request.map, 'terrain', 0, 0)?.text, 'A');
    assert.equal(getCell(request.map, 'terrain', 1, 0)?.text, 'B');
  });

  test('local commands do not change the shown map', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    sync.apply(paint(0, 'A'));
    assert.equal(sync.shownMap, base);
  });

  test('rebases unsaved commands onto remote updates', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    sync.apply(paint(0, 'A'));
    const remote = applyCommand(base, paint(1, 'R'));
    sync.receive({ version: v2, map: remote });
    assert.equal(sync.overwritten, 0);
    assert.equal(getCell(sync.shownMap, 'terrain', 0, 0)?.text, 'A');
    assert.equal(getCell(sync.shownMap, 'terrain', 1, 0)?.text, 'R');
    assert.equal(sync.startSave()!.expectedVersion, v2);
  });

  test('counts overwritten cells until reset', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    sync.apply(paint(0, 'A'));
    sync.receive({ version: v2, map: applyCommand(base, paint(0, 'R')) });
    assert.equal(sync.overwritten, 1);
    assert.equal(getCell(sync.shownMap, 'terrain', 0, 0)?.text, 'A');
    sync.resetOverwritten();
    assert.equal(sync.overwritten, 0);
  });

  test('defers remote updates during a save and merges the newest afterwards', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    sync.apply(paint(0, 'A'));
    sync.startSave();
    sync.receive({ version: v3, map: applyCommand(base, paint(1, 'Y')) });
    sync.receive({ version: v2, map: applyCommand(base, paint(1, 'X')) });
    assert.equal(getCell(sync.shownMap, 'terrain', 1, 0), null);
    sync.saveFailed();
    assert.equal(getCell(sync.shownMap, 'terrain', 0, 0)?.text, 'A');
    assert.equal(getCell(sync.shownMap, 'terrain', 1, 0)?.text, 'Y');
    assert.equal(sync.startSave()!.expectedVersion, v3);
  });

  test('keeps an undo made during a save when the original edit was saved', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    const command = paint(0, 'A');
    sync.apply(command);
    const request = sync.startSave()!;
    sync.apply(invertCommand(command));
    sync.receive({ version: v3, map: applyCommand(request.map, paint(1, 'R')) });
    sync.saveSucceeded(v2);

    const next = sync.startSave()!;
    assert.equal(next.expectedVersion, v3);
    assert.equal(getCell(next.map, 'terrain', 0, 0), null);
    assert.equal(getCell(next.map, 'terrain', 1, 0)?.text, 'R');
  });

  test('has nothing to save once local edits cancel out', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    const command = paint(0, 'A');
    sync.apply(command);
    sync.apply(invertCommand(command));
    assert.equal(sync.hasUnsaved, false);
    assert.equal(sync.startSave(), null);
  });
});
