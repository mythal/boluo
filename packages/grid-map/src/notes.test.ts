import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ChangeSet, applyCommand } from './command';
import { createGridMap, getCell, viewableLayers } from './model';
import {
  collectMapNotes,
  isNoteEditable,
  isNoteTargetStale,
  noteInitialText,
  overlapsNoteTarget,
} from './notes';
import { createLayerCommand, updateCellsFacing, updateCellsText } from './operations';

describe('notes', () => {
  test('aggregates truncated text across visible layers even when topped by a short token', () => {
    let map = createGridMap(6, 4);
    const changes = new ChangeSet(map);
    changes.set('terrain', 2, 1, {
      text: '🌲 密林：移动消耗×2',
      badge: '',
      fg: null,
      bg: '#86efac',
    });
    changes.set('object', 2, 1, { text: '🪤 捕兽夹 DC 13', badge: '', fg: null, bg: null });
    changes.set('creature', 2, 1, { text: '🧙', badge: '', fg: null, bg: null });
    map = applyCommand(map, changes.toCommand('paint')!);

    const notes = collectMapNotes(viewableLayers(map, false), false, 'square');
    assert.deepEqual(
      notes.map((note) => [note.layer.id, note.text.inline, note.text.detail]),
      [
        ['object', '🪤', '捕兽夹 DC 13'],
        ['terrain', '🌲', '密林：移动消耗×2'],
      ],
    );
  });

  test('hides truncated entries under fog in player view and reveals them in GM mode', () => {
    let map = createGridMap(4, 4);
    const fog = createLayerCommand(map, {
      kind: 'mask',
      name: { kind: 'custom', text: 'Fog' },
      fillMask: false,
    })!;
    map = applyCommand(map, fog.command);
    const changes = new ChangeSet(map);
    changes.set('object', 1, 1, { text: '📜 隐藏线索', badge: '1', fg: null, bg: null });
    changes.set('object', 2, 1, { text: '🚪 已知大门', badge: '2', fg: null, bg: null });
    changes.set(fog.layerId, 1, 1, { text: '', badge: '', fg: null, bg: '#9ca3af' });
    map = applyCommand(map, changes.toCommand('paint')!);

    assert.deepEqual(
      collectMapNotes(viewableLayers(map, false), false, 'square').map((note) => note.text.detail),
      ['已知大门'],
    );
    assert.deepEqual(
      collectMapNotes(viewableLayers(map, true), true, 'square').map((note) => note.text.detail),
      ['隐藏线索', '已知大门'],
    );
  });

  test('groups identical truncated cells per layer and sorts naturally by badge or prefix', () => {
    let map = createGridMap(6, 4);
    const changes = new ChangeSet(map);
    const forest = { text: '🌲 密林：困难地形', badge: '', fg: null, bg: '#86efac' };
    changes.set('terrain', 4, 2, forest);
    changes.set('terrain', 1, 0, forest);
    changes.set('terrain', 3, 0, forest);
    changes.set('object', 0, 0, { text: '🚪 密室', badge: '10', fg: null, bg: null });
    changes.set('object', 1, 0, { text: '🚪 走廊', badge: '2', fg: null, bg: null });
    changes.set('object', 2, 0, { text: '🚪 大厅', badge: '1', fg: null, bg: null });
    changes.set('creature', 0, 1, { text: 'BOSS', badge: '', fg: null, bg: null });
    map = applyCommand(map, changes.toCommand('paint')!);

    const notes = collectMapNotes(viewableLayers(map, false), false, 'square');
    assert.deepEqual(
      notes.map((note) => [note.layer.id, note.cell.badge, note.text.detail]),
      [
        ['object', '1', '大厅'],
        ['object', '2', '走廊'],
        ['object', '10', '密室'],
        ['terrain', '', '密林：困难地形'],
      ],
    );
    assert.deepEqual(notes[3]!.points, [
      { x: 1, y: 0 },
      { x: 3, y: 0 },
      { x: 4, y: 2 },
    ]);
  });

  test('updateCellsText updates single or grouped cells and skips fogged cells in player view', () => {
    let map = createGridMap(4, 2);
    const fog = createLayerCommand(map, {
      kind: 'mask',
      name: { kind: 'custom', text: 'Fog' },
      fillMask: false,
    })!;
    map = applyCommand(map, fog.command);
    const changes = new ChangeSet(map);
    changes.set('terrain', 0, 0, { text: '🌲 密林', badge: '', fg: null, bg: '#86efac' });
    changes.set('terrain', 1, 0, { text: '🌲 密林', badge: '', fg: null, bg: '#86efac' });
    changes.set(fog.layerId, 1, 0, { text: '', badge: '', fg: null, bg: '#9ca3af' });
    map = applyCommand(map, changes.toCommand('paint')!);

    const cmd = updateCellsText(
      map,
      'terrain',
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
      ],
      '🌲 密林：半身掩护',
      false,
    );
    assert.ok(cmd);
    const next = applyCommand(map, cmd);
    assert.equal(getCell(next, 'terrain', 0, 0)?.text, '🌲 密林：半身掩护');
    assert.equal(getCell(next, 'terrain', 0, 0)?.bg, '#86efac');
    assert.equal(getCell(next, 'terrain', 1, 0)?.text, '🌲 密林');
  });

  test('isNoteTargetStale tolerates recolors/re-badges and flags moved or changed cells', () => {
    let map = createGridMap(4, 2);
    const setup = new ChangeSet(map);
    setup.set('terrain', 0, 0, { text: '🌲 密林', badge: '', fg: null, bg: '#86efac' });
    setup.set('terrain', 1, 0, { text: '🌲 密林', badge: '', fg: null, bg: '#86efac' });
    map = applyCommand(map, setup.toCommand('paint')!);

    const [snapshot] = collectMapNotes(viewableLayers(map, false), false, 'square');
    assert.ok(snapshot);

    // Recoloring one cell splits the group but keeps the same text at both original coordinates.
    const recolor = new ChangeSet(map);
    recolor.set('terrain', 0, 0, { text: '🌲 密林', badge: '1', fg: null, bg: '#fde047' });
    const recoloredMap = applyCommand(map, recolor.toCommand('paint')!);
    assert.equal(
      isNoteTargetStale(
        snapshot,
        collectMapNotes(viewableLayers(recoloredMap, false), false, 'square'),
      ),
      false,
    );

    // Painting the same note elsewhere keeps the original snapshot valid without expanding it.
    const extra = new ChangeSet(map);
    extra.set('terrain', 2, 0, { text: '🌲 密林', badge: '', fg: null, bg: '#86efac' });
    const expandedMap = applyCommand(map, extra.toCommand('paint')!);
    assert.equal(
      isNoteTargetStale(
        snapshot,
        collectMapNotes(viewableLayers(expandedMap, false), false, 'square'),
      ),
      false,
    );

    // Removing one of the snapshot's cells marks the edit stale.
    const remove = new ChangeSet(map);
    remove.set('terrain', 1, 0, null);
    const removedMap = applyCommand(map, remove.toCommand('clear')!);
    assert.equal(
      isNoteTargetStale(
        snapshot,
        collectMapNotes(viewableLayers(removedMap, false), false, 'square'),
      ),
      true,
    );
  });

  test('isNoteEditable blocks read-only mode and hides draft notes outside GM mode', () => {
    let map = createGridMap(2, 2);
    const draft = createLayerCommand(map, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Secret' },
    })!;
    map = applyCommand(map, draft.command);
    const setup = new ChangeSet(map);
    setup.set('terrain', 0, 0, { text: '🌲 密林', badge: '', fg: null, bg: null });
    setup.set(draft.layerId, 1, 0, { text: '🗝️ 密道', badge: '', fg: null, bg: null });
    map = applyCommand(map, setup.toCommand('paint')!);

    const notes = collectMapNotes(viewableLayers(map, true), true, 'square');
    const draftNote = notes.find((note) => note.layer.id === draft.layerId)!;
    const normalNote = notes.find((note) => note.layer.id === 'terrain')!;

    assert.equal(isNoteEditable(normalNote, false, false), true);
    assert.equal(isNoteEditable(normalNote, true, true), false);
    assert.equal(isNoteEditable(draftNote, false, true), true);
    assert.equal(isNoteEditable(draftNote, false, false), false);
  });

  test('overlapsNoteTarget requires a shared coordinate even when text and style match', () => {
    let map = createGridMap(4, 1);
    const setup = new ChangeSet(map);
    setup.set('terrain', 0, 0, { text: '🌲 密林', badge: '', fg: null, bg: '#86efac' });
    map = applyCommand(map, setup.toCommand('paint')!);
    const [snapshot] = collectMapNotes(viewableLayers(map, false), false, 'square');
    assert.ok(snapshot);

    const moved = new ChangeSet(map);
    moved.set('terrain', 0, 0, null);
    moved.set('terrain', 2, 0, { text: '🌲 密林', badge: '', fg: null, bg: '#86efac' });
    const movedMap = applyCommand(map, moved.toCommand('paint')!);
    const [movedNote] = collectMapNotes(viewableLayers(movedMap, false), false, 'square');
    assert.ok(movedNote);
    assert.equal(movedNote.key, snapshot.key);
    assert.equal(overlapsNoteTarget(movedNote, snapshot), false);
  });

  test('ignores facing when grouping notes and preserves each cell facing when editing note text', () => {
    let map = createGridMap(4, 1, 'square');
    const setup = new ChangeSet(map);
    setup.set('creature', 0, 0, { text: '🧙 [↗]', badge: '', fg: null, bg: null });
    setup.set('creature', 1, 0, { text: '[↑]', badge: '', fg: null, bg: null });
    setup.set('object', 2, 0, { text: '🚪 橡木门 [↑]', badge: '', fg: null, bg: null });
    setup.set('object', 3, 0, { text: '🚪 橡木门 [→]', badge: '', fg: null, bg: null });
    map = applyCommand(map, setup.toCommand('text')!);

    const notes = collectMapNotes(viewableLayers(map, false), false, 'square');
    assert.equal(notes.length, 1);
    const doorNote = notes[0]!;
    assert.equal(doorNote.text.detail, '橡木门');
    assert.equal(doorNote.cell.text, '🚪 橡木门');
    assert.equal(noteInitialText(doorNote, 'square'), '🚪 橡木门');
    assert.deepEqual(doorNote.points, [
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ]);

    // Turning one of the doors does not invalidate the note editing snapshot.
    const turned = applyCommand(
      map,
      updateCellsFacing(map, [{ layer: 'object', point: { x: 2, y: 0 } }], 'S', false)!,
    );
    assert.equal(
      isNoteTargetStale(doorNote, collectMapNotes(viewableLayers(turned, false), false, 'square')),
      false,
    );

    // Updating text without an explicit facing keeps each door's existing facing intact.
    const updated = applyCommand(
      turned,
      updateCellsText(turned, 'object', doorNote.points, '🚪 铁门', false)!,
    );
    assert.equal(getCell(updated, 'object', 2, 0)?.text, '🚪 铁门 [↓]');
    assert.equal(getCell(updated, 'object', 3, 0)?.text, '🚪 铁门 [→]');

    // Explicitly providing a facing applies it to all targeted cells.
    const explicit = applyCommand(
      updated,
      updateCellsText(updated, 'object', doorNote.points, '🚪 铁门 [←]', false)!,
    );
    assert.equal(getCell(explicit, 'object', 2, 0)?.text, '🚪 铁门 [←]');
    assert.equal(getCell(explicit, 'object', 3, 0)?.text, '🚪 铁门 [←]');
  });

  test('deleting the facing of a facing-only note removes it', () => {
    let map = createGridMap(2, 1);
    const setup = new ChangeSet(map);
    setup.set('object', 0, 0, { text: '[→]\nGuards the gate', badge: '', fg: null, bg: null });
    map = applyCommand(map, setup.toCommand('text')!);
    const [note] = collectMapNotes(viewableLayers(map, false), false, 'square');
    assert.equal(noteInitialText(note!, 'square'), '[→]\nGuards the gate');
    const edited = applyCommand(
      map,
      updateCellsText(map, 'object', note!.points, 'Guards the gate', false)!,
    );
    assert.equal(getCell(edited, 'object', 0, 0)?.text, 'Guards the gate');
  });
});
