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

  describe('requests that may have been saved', () => {
    const v4 = '0004';
    const undo = (command: Command) => invertCommand(command);

    test('keeps an undo when the edit it undoes turns out to be saved', () => {
      const sync = new GridMapSync({ version: v1, map: base });
      const command = paint(0, 'A');
      sync.apply(command);
      const request = sync.startSave()!;
      sync.apply(undo(command));
      sync.saveUnknown();

      // The retry conflicts with the version the first request created.
      sync.startSave();
      sync.saveFailed({ version: v2, map: request.map });
      assert.equal(sync.overwritten, 0);
      assert.equal(getCell(sync.shownMap, 'terrain', 0, 0), null);
      const next = sync.startSave()!;
      assert.equal(next.expectedVersion, v2);
      assert.equal(getCell(next.map, 'terrain', 0, 0), null);
    });

    test('matches the newest request that was saved after repeated failures', () => {
      const sync = new GridMapSync({ version: v1, map: base });
      const command = paint(0, 'A');
      sync.apply(command);
      sync.startSave();
      sync.apply(undo(command));
      sync.saveUnknown();
      sync.apply(paint(1, 'B'));
      const second = sync.startSave()!;
      sync.apply(paint(2, 'C'));
      sync.saveUnknown();

      // The second request carried the first batch too, so both were saved.
      sync.receive({ version: v3, map: second.map });
      const next = sync.startSave()!;
      assert.equal(next.expectedVersion, v3);
      assert.equal(getCell(next.map, 'terrain', 0, 0), null);
      assert.equal(getCell(next.map, 'terrain', 1, 0)?.text, 'B');
      assert.equal(getCell(next.map, 'terrain', 2, 0)?.text, 'C');
    });

    test('treats the batch as unsaved when no remote map matches', () => {
      const sync = new GridMapSync({ version: v1, map: base });
      sync.apply(paint(0, 'A'));
      sync.startSave();
      sync.saveUnknown();

      sync.receive({ version: v2, map: applyCommand(base, paint(0, 'R')) });
      assert.equal(sync.overwritten, 1);
      assert.equal(getCell(sync.shownMap, 'terrain', 0, 0)?.text, 'A');
      assert.equal(sync.startSave()!.expectedVersion, v2);
    });

    test('retries the batch and confirms it when the retry is saved', () => {
      const sync = new GridMapSync({ version: v1, map: base });
      sync.apply(paint(0, 'A'));
      sync.startSave();
      sync.saveUnknown();
      assert.equal(sync.hasUnsaved, true);

      const retry = sync.startSave()!;
      assert.equal(retry.expectedVersion, v1);
      assert.equal(getCell(retry.map, 'terrain', 0, 0)?.text, 'A');
      sync.saveSucceeded(v4);
      assert.equal(sync.hasUnsaved, false);
    });

    test('keeps the batch unconfirmed when a later request is rejected', () => {
      const sync = new GridMapSync({ version: v1, map: base });
      const command = paint(0, 'A');
      sync.apply(command);
      const first = sync.startSave()!;
      sync.saveUnknown();
      sync.apply(undo(command));
      sync.startSave();
      sync.saveFailed();

      sync.receive({ version: v2, map: first.map });
      assert.equal(getCell(sync.shownMap, 'terrain', 0, 0), null);
      assert.equal(sync.startSave()!.expectedVersion, v2);
    });
  });

  test('replace marks the map unsaved, survives a conflict, and clears once confirmed', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    const resized = createGridMap(6, 6);
    sync.replace(resized);
    assert.equal(sync.hasUnsaved, true);
    assert.equal(sync.shownMap, resized);

    const first = sync.startSave()!;
    assert.equal(first.expectedVersion, v1);
    assert.equal(first.map, resized);

    const remote = applyCommand(base, paint(0, 'R'));
    sync.saveFailed({ version: v2, map: remote });
    assert.equal(sync.hasUnsaved, true);

    const retry = sync.startSave()!;
    assert.equal(retry.expectedVersion, v2);
    assert.equal(retry.map, resized);
    sync.saveUnknown();

    sync.receive({ version: v3, map: resized });
    assert.equal(sync.hasUnsaved, false);
    assert.equal(sync.savedVersion, v3);
  });
});
