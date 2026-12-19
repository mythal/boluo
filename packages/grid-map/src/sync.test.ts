import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { type Command, applyCommand, invertCommand } from './command';
import { appendGmModeLog, appendUnmaskLog } from './log';
import { type Cell, createGridMap, findLayer, getCell } from './model';
import { createLayerCommand, removeLayerCommand, updateLayerCommand } from './operations';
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

  test('keeps unsaved log entries even if cell edits cancel out via undo', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    const command = paint(0, 'A');
    sync.apply(command);
    const { entry } = appendUnmaskLog([], { id: 'u1', name: 'Alice' }, [{ x: 0, y: 0 }], 1000)!;
    sync.recordLog(entry);
    sync.apply(invertCommand(command));

    assert.equal(sync.hasUnsaved, true);
    const req = sync.startSave()!;
    assert.equal(req.map.log.length, 1);
    assert.equal(req.map.log[0]!.id, entry.id);
    assert.equal(getCell(req.map, 'terrain', 0, 0), null);
  });

  test('rebases concurrent layer ops and merges logs with remote cell edits', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    const draft = createLayerCommand(base, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Ambush' },
    })!;
    sync.apply(draft.command);
    const gmLog = appendGmModeLog([], { id: 'gm', name: 'GM' }, 1000).entry;
    sync.recordLog(gmLog);

    const playerLog = appendUnmaskLog(
      [],
      { id: 'p1', name: 'Alice' },
      [{ x: 1, y: 0 }],
      1200,
    )!.entry;
    const remote = {
      ...applyCommand(base, paint(1, 'R')),
      log: [playerLog],
    };
    sync.receive({ version: v2, map: remote });

    assert.ok(findLayer(sync.shownMap, draft.layerId));
    assert.equal(getCell(sync.shownMap, 'terrain', 1, 0)?.text, 'R');
    assert.deepEqual(
      sync.shownMap.log.map((e) => e.id),
      [gmLog.id, playerLog.id],
    );
  });

  test('deleting a layer and undoing cancels out so conflict rebase keeps remote edits', () => {
    const start = applyCommand(base, paint(0, 'A'));
    const sync = new GridMapSync({ version: v1, map: start });
    const remove = removeLayerCommand(start, 'terrain')!;
    const restore = invertCommand(remove);

    sync.apply(remove);
    sync.apply(restore);
    assert.equal(sync.hasUnsaved, false);

    sync.apply(remove);
    sync.startSave();
    sync.apply(restore);
    const remote = applyCommand(start, paint(1, 'R'));
    sync.saveFailed({ version: v2, map: remote });
    assert.equal(sync.hasUnsaved, false);
    assert.equal(getCell(sync.shownMap, 'terrain', 0, 0)?.text, 'A');
    assert.equal(getCell(sync.shownMap, 'terrain', 1, 0)?.text, 'R');
  });

  test('rebasing independent layer metadata updates preserves both fields', () => {
    const draft = createLayerCommand(base, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Ambush' },
    })!;
    const start = applyCommand(base, draft.command);
    const sync = new GridMapSync({ version: v1, map: start });
    sync.apply(updateLayerCommand(start, draft.layerId, { description: 'South wall' })!);

    const remote = applyCommand(
      start,
      updateLayerCommand(start, draft.layerId, { kind: 'normal' })!,
    );
    sync.receive({ version: v2, map: remote });
    const layer = findLayer(sync.shownMap, draft.layerId)!;
    assert.equal(layer.kind, 'normal');
    assert.equal(layer.description, 'South wall');
  });

  test('deleting a layer from an unknown save still deletes it when the save succeeded', () => {
    const draft = createLayerCommand(base, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Ambush' },
    })!;
    const sync = new GridMapSync({ version: v1, map: base });
    sync.apply(draft.command);
    const first = sync.startSave()!;
    sync.saveUnknown();

    const remove = removeLayerCommand(sync.localMap, draft.layerId)!;
    sync.apply(remove);

    const remoteSaved = applyCommand(first.map, paint(1, 'R'));
    sync.receive({ version: v2, map: remoteSaved });
    assert.equal(findLayer(sync.shownMap, draft.layerId), undefined);
    assert.equal(getCell(sync.shownMap, 'terrain', 1, 0)?.text, 'R');
    assert.equal(sync.hasUnsaved, true);
    const retry = sync.startSave()!;
    assert.equal(findLayer(retry.map, draft.layerId), undefined);
  });

  test('deleting a layer from an unknown save cancels cleanly when the save never landed', () => {
    const draft = createLayerCommand(base, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Ambush' },
    })!;
    const sync = new GridMapSync({ version: v1, map: base });
    sync.apply(draft.command);
    sync.startSave();
    sync.saveUnknown();
    sync.apply(removeLayerCommand(sync.localMap, draft.layerId)!);
    sync.receive({ version: v2, map: applyCommand(base, paint(1, 'R')) });
    assert.equal(findLayer(sync.shownMap, draft.layerId), undefined);
    assert.equal(sync.hasUnsaved, false);
  });

  test('cancelling an added layer drops its pending cells so undone cells do not return', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    const added = createLayerCommand(base, {
      kind: 'normal',
      name: { kind: 'custom', text: 'Props' },
    })!;
    sync.apply(added.command);

    const drawOnNew: Command = {
      kind: 'paint',
      changes: [{ layer: added.layerId, x: 0, y: 0, before: null, after: text('A') }],
    };
    sync.apply(drawOnNew);

    const remove = removeLayerCommand(sync.localMap, added.layerId)!;
    sync.apply(remove);
    assert.equal(sync.hasUnsaved, false);

    sync.apply(invertCommand(remove));
    sync.apply(invertCommand(drawOnNew));

    sync.receive({ version: v2, map: applyCommand(base, paint(1, 'R')) });
    assert.ok(findLayer(sync.shownMap, added.layerId));
    assert.equal(getCell(sync.shownMap, added.layerId, 0, 0), null);
    assert.equal(getCell(sync.shownMap, 'terrain', 1, 0)?.text, 'R');
  });

  test('undoing a rebased layer update stays unsaved when local differs from the server', () => {
    const start = applyCommand(base, updateLayerCommand(base, 'terrain', { description: 'A' })!);
    const sync = new GridMapSync({ version: v1, map: start });

    const localEdit = updateLayerCommand(start, 'terrain', { description: 'B' })!;
    sync.apply(localEdit);

    const remote = applyCommand(start, updateLayerCommand(start, 'terrain', { description: 'R' })!);
    sync.receive({ version: v2, map: remote });
    assert.equal(findLayer(sync.shownMap, 'terrain')?.description, 'B');

    sync.apply(invertCommand(localEdit));
    assert.equal(findLayer(sync.localMap, 'terrain')?.description, 'A');
    assert.equal(sync.hasUnsaved, true);
    const req = sync.startSave()!;
    assert.equal(findLayer(req.map, 'terrain')?.description, 'A');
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

  test('crops cells of a rebased added layer when a remote update shrinks the map', () => {
    const sync = new GridMapSync({ version: v1, map: base });
    const created = createLayerCommand(base, {
      kind: 'mask',
      name: { kind: 'custom', text: 'Fog' },
      fillMask: true,
    })!;
    sync.apply(created.command);

    sync.receive({ version: v2, map: createGridMap(2, 1) });
    const fog = findLayer(sync.shownMap, created.layerId);
    assert.ok(fog);
    assert.deepEqual(Object.keys(fog.cells).sort(), ['0,0', '1,0']);
  });
});
