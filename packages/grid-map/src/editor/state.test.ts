import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ChangeSet, type Command, applyCommand } from '../command';
import { createGridMap, defaultLayerOf, getCell } from '../model';
import {
  createLayerCommand,
  removeLayerCommand,
  setDefaultLayerCommand,
  updateLayerCommand,
} from '../operations';
import {
  type EditAction,
  type EditorState,
  applyEdit,
  createEditorState,
  editorReducer,
  effectiveTool,
  fitView,
  nextRedoCommand,
  nextUndoCommand,
  visibleLayers,
} from './state';
import { type CellStroke, startTrace, traceStroke } from './stroke';

const edit = (state: EditorState, action: EditAction) => applyEdit(state, action).state;

const textStroke = (text: string, badge = ''): CellStroke => ({
  tool: 'text',
  text,
  badge,
  fg: '#000',
});

const commitText = (
  state: EditorState,
  x: number,
  y: number,
  stroke: CellStroke,
  symbols: readonly string[] = [],
): EditAction => ({
  type: 'commitStroke',
  trace: traceStroke(state.map, startTrace(stroke, state.layer), [{ x, y }]),
  symbols,
});

test('an editor starts on the default layer, or on the bottom one without a usable default', () => {
  const map = createGridMap(3, 3);
  assert.equal(createEditorState(map).layer, 'creature');
  assert.equal(createEditorState({ ...map, defaultLayer: null }).layer, 'terrain');
  assert.equal(createEditorState({ ...map, defaultLayer: 'gone' }).layer, 'terrain');
  for (const kind of ['draft', 'mask'] as const) {
    const changed = applyCommand(map, updateLayerCommand(map, 'creature', { kind })!);
    assert.equal(createEditorState(changed).layer, 'terrain');
  }
});

test('the default layer never starts an editor on a mask while another layer is in view', () => {
  const map = createGridMap(3, 3);
  const masked = applyCommand(map, updateLayerCommand(map, 'terrain', { kind: 'mask' })!);
  assert.equal(createEditorState({ ...masked, defaultLayer: null }).layer, 'object');
  const draft = applyCommand(masked, updateLayerCommand(masked, 'creature', { kind: 'draft' })!);
  assert.equal(createEditorState(draft).layer, 'object');
});

test('undo restores a default that named a removed layer', () => {
  let state = editorReducer(createEditorState(createGridMap(3, 3)), {
    type: 'setGmMode',
    gmMode: true,
  });
  const run = (command: Command | null) => {
    state = applyEdit(state, { type: 'execute', revision: state.mapRevision, command }).state;
  };
  run(removeLayerCommand(state.map, 'creature'));
  run(setDefaultLayerCommand(state.map, 'object'));
  state = applyEdit(state, { type: 'undo' }).state;
  assert.equal(state.map.defaultLayer, 'creature');
  assert.equal(state.map.layers.length, 2);
  state = applyEdit(state, { type: 'undo' }).state;
  assert.equal(defaultLayerOf(state.map).id, 'creature');
});

test('setting the default layer can be undone and needs GM mode', () => {
  const state = createEditorState(createGridMap(3, 3));
  const command = setDefaultLayerCommand(state.map, 'object');
  assert.equal(setDefaultLayerCommand(state.map, 'creature'), null);
  assert.equal(setDefaultLayerCommand(state.map, 'gone'), null);
  const execute = { type: 'execute', revision: state.mapRevision, command } as const;
  assert.equal(applyEdit(state, execute).state, state);
  const gm = editorReducer(state, { type: 'setGmMode', gmMode: true });
  const changed = applyEdit(gm, execute).state;
  assert.equal(changed.map.defaultLayer, 'object');
  assert.equal(changed.layer, 'creature');
  assert.equal(applyEdit(changed, { type: 'undo' }).state.map.defaultLayer, 'creature');
});

test('new maps always open with the pan tool by default', () => {
  const state = createEditorState(createGridMap(3, 3));
  assert.equal(state.tool, 'pan');
});

test('switching tools selects the matching color without resetting a manual choice on refocus', () => {
  let state = createEditorState(createGridMap(3, 3));
  state = editorReducer(state, { type: 'setTool', tool: 'text' });
  assert.equal(state.paintTarget, 'fg');
  state = editorReducer(state, { type: 'setTool', tool: 'brush' });
  assert.equal(state.paintTarget, 'bg');
  state = editorReducer(state, { type: 'setPaintTarget', target: 'fg' });
  state = editorReducer(state, { type: 'setTool', tool: 'brush' });
  assert.equal(state.paintTarget, 'fg');
});

describe('layer visibility state', () => {
  test('filters visible layers in map order with reordered and custom layers', () => {
    const map = createGridMap(3, 3);
    const [terrain, ...rest] = map.layers;
    const custom = {
      id: 'notes',
      name: { kind: 'custom', text: 'Notes' } as const,
      kind: 'normal' as const,
      icon: null,
      description: '',
      cells: {},
    };
    let state = createEditorState({ ...map, layers: [...rest, custom, terrain!] });
    state = editorReducer(state, { type: 'toggleLayerVisibility', layer: 'creature' });
    state = editorReducer(state, { type: 'setLayer', layer: 'terrain' });
    assert.deepEqual(
      visibleLayers(state.map, state.hiddenLayers).map(({ id }) => id),
      ['object', 'notes', 'terrain'],
    );
    state = editorReducer(state, { type: 'showAllLayers' });
    assert.equal(state.hiddenLayers.size, 0);
  });

  test('switching to or editing a hidden layer reveals it', () => {
    let state = createEditorState(createGridMap(3, 3));
    state = editorReducer(state, { type: 'toggleLayerVisibility', layer: 'object' });
    assert.equal(state.hiddenLayers.has('object'), true);

    state = editorReducer(state, { type: 'setLayer', layer: 'object' });
    assert.equal(state.layer, 'object');
    assert.equal(state.hiddenLayers.has('object'), false);

    state = editorReducer(state, { type: 'toggleLayerVisibility', layer: 'object' });
    assert.equal(state.hiddenLayers.has('object'), true);
    const changes = new ChangeSet(state.map);
    changes.set('object', 0, 0, { text: '🚪', badge: '', fg: null, bg: null });
    state = edit(state, {
      type: 'execute',
      revision: state.mapRevision,
      command: changes.toCommand('text'),
    });
    assert.equal(state.hiddenLayers.has('object'), false);
  });

  test('a picked symbol goes to the text or the badge', () => {
    let state = createEditorState(createGridMap(3, 3));
    state = editorReducer(state, { type: 'pickSymbol', symbol: '👹', target: 'text' });
    state = editorReducer(state, { type: 'pickSymbol', symbol: '💀', target: 'badge' });
    assert.equal(state.text, '👹 ');
    assert.equal(state.badge, '💀');
    assert.equal(state.tool, 'text');
    assert.equal(state.paintTarget, 'fg');
    assert.deepEqual(state.recentSymbols, []);
    state = edit(state, commitText(state, 0, 0, textStroke('👹', state.badge), ['💀', '👹']));
    state = edit(state, commitText(state, 1, 0, textStroke('', state.badge), ['💀']));
    assert.deepEqual(state.recentSymbols, ['💀', '👹']);
    state = editorReducer(state, { type: 'pickSymbol', symbol: '┌', target: 'text' });
    assert.equal(state.text, '┌');
  });

  test('setFacing rewrites the first line and pickSymbol preserves facing for non-wall symbols', () => {
    let state = createEditorState(createGridMap(3, 3, 'square'));
    state = editorReducer(state, { type: 'setFacing', facing: 'NE' });
    assert.equal(state.text, '[↗]');
    assert.equal(state.tool, 'text');
    assert.equal(state.paintTarget, 'fg');

    state = editorReducer(state, { type: 'pickSymbol', symbol: '🐺', target: 'text' });
    assert.equal(state.text, '🐺 [↗]');

    state = editorReducer(state, { type: 'setFacing', facing: 'S' });
    assert.equal(state.text, '🐺 [↓]');

    state = editorReducer(state, { type: 'pickSymbol', symbol: '┌', target: 'text' });
    assert.equal(state.text, '┌');

    state = editorReducer(state, { type: 'setText', text: '🧙 首领 [←]\nHP 20' });
    state = editorReducer(state, { type: 'setFacing', facing: null });
    assert.equal(state.text, '🧙 首领\nHP 20');
  });

  test('the badge advances by one on request, starting at 1', () => {
    let state = createEditorState(createGridMap(3, 3));
    state = editorReducer(state, { type: 'incrementBadge' });
    assert.equal(state.badge, '1');
    state = editorReducer(state, { type: 'incrementBadge' });
    assert.equal(state.badge, '2');
    state = editorReducer(state, { type: 'setBadge', badge: 'A' });
    state = editorReducer(state, { type: 'incrementBadge' });
    assert.equal(state.badge, 'B');
  });
});

test('a change on a previous map cannot change the current map or history', () => {
  const initial = createEditorState(createGridMap(2, 2));
  const first = new ChangeSet(initial.map);
  first.set(initial.layer, 0, 0, { text: 'A', badge: '', fg: null, bg: null });
  const painted = edit(initial, {
    type: 'execute',
    revision: initial.mapRevision,
    command: first.toCommand('text'),
  });

  const pending = new ChangeSet(painted.map);
  pending.set(painted.layer, 1, 1, { text: '👹', badge: '', fg: null, bg: null });
  const undone = edit(painted, { type: 'undo' });
  const attempted = edit(undone, {
    type: 'execute',
    revision: painted.mapRevision,
    command: pending.toCommand('text'),
  });
  assert.equal(attempted, undone);
});

describe('external sync', () => {
  const text = (value: string) => ({ text: value, badge: '', fg: null, bg: null });

  test('reported commands keep another map in sync through edit, undo, and redo', () => {
    let replica = createGridMap(2, 1);
    let state = createEditorState(createGridMap(2, 1));
    const changes = new ChangeSet(state.map);
    changes.set('terrain', 0, 0, text('A'));
    const command = changes.toCommand('paint')!;
    const steps: [EditAction, string | null][] = [
      [{ type: 'execute', revision: state.mapRevision, command }, 'A'],
      [{ type: 'undo' }, null],
      [{ type: 'redo' }, 'A'],
    ];
    for (const [action, expected] of steps) {
      const result = applyEdit(state, action);
      state = result.state;
      assert.ok(result.command);
      replica = applyCommand(replica, result.command);
      assert.equal(getCell(state.map, 'terrain', 0, 0)?.text ?? null, expected);
      assert.deepEqual(replica, state.map);
    }
  });

  test('replacing the map falls back to an existing layer', () => {
    let state = createEditorState(createGridMap(2, 1));
    state = editorReducer(state, { type: 'setLayer', layer: 'object' });
    const remote = { ...createGridMap(2, 1), layers: createGridMap(2, 1).layers.slice(2) };
    const next = editorReducer(state, { type: 'replaceMap', map: remote });
    assert.equal(next.map, remote);
    assert.equal(next.layer, 'creature');
  });

  test('a stroke lands on a remote update, which keeps undo for untouched cells', () => {
    const state = createEditorState(createGridMap(2, 1), 'terrain');
    const first = new ChangeSet(state.map);
    first.set('terrain', 0, 0, text('A'));
    const edited = edit(state, {
      type: 'execute',
      revision: state.mapRevision,
      command: first.toCommand('text'),
    });
    const second = new ChangeSet(edited.map);
    second.set('terrain', 1, 0, text('B'));
    const undone = edit(
      edit(edited, {
        type: 'execute',
        revision: edited.mapRevision,
        command: second.toCommand('text'),
      }),
      { type: 'undo' },
    );

    const remoteChanges = new ChangeSet(undone.map);
    remoteChanges.set('terrain', 0, 0, text('R'));
    const remote = applyCommand(undone.map, remoteChanges.toCommand('paint')!);
    const strokeOnOld = commitText(undone, 1, 0, textStroke('L'));
    const replaced = editorReducer(undone, { type: 'replaceMap', map: remote });

    const stroked = applyEdit(replaced, strokeOnOld);
    assert.equal(getCell(stroked.state.map, 'terrain', 1, 0)?.text, 'L');
    assert.equal(getCell(stroked.state.map, 'terrain', 0, 0)?.text, 'R');
    const strokeUndone = applyEdit(stroked.state, { type: 'undo' });
    assert.equal(getCell(strokeUndone.state.map, 'terrain', 1, 0), null);
    assert.equal(getCell(strokeUndone.state.map, 'terrain', 0, 0)?.text, 'R');

    // Undoing A would wipe out R, so the entry is dropped.
    const undoA = applyEdit(replaced, { type: 'undo' });
    assert.equal(undoA.command, null);
    assert.equal(undoA.state.history.past.length, 0);
    assert.equal(getCell(undoA.state.map, 'terrain', 0, 0)?.text, 'R');

    const redoB = applyEdit(replaced, { type: 'redo' });
    assert.ok(redoB.command);
    assert.equal(getCell(redoB.state.map, 'terrain', 1, 0)?.text, 'B');
  });

  test('a separately decoded copy of the working map preserves undo history', () => {
    const state = createEditorState(createGridMap(1, 1));
    const changes = new ChangeSet(state.map);
    changes.set('terrain', 0, 0, text('A'));
    const command = changes.toCommand('paint')!;
    const edited = edit(state, {
      type: 'execute',
      revision: state.mapRevision,
      command,
    });
    const echoed = editorReducer(edited, { type: 'replaceMap', map: structuredClone(edited.map) });
    const undone = applyEdit(echoed, { type: 'undo' });
    assert.ok(undone.command);
    assert.equal(getCell(undone.state.map, 'terrain', 0, 0), null);
  });

  test('replacing with a resized map clears undo history and selection', () => {
    const state = createEditorState(createGridMap(2, 2));
    const changes = new ChangeSet(state.map);
    changes.set('terrain', 0, 0, text('A'));
    const edited = edit(state, {
      type: 'execute',
      revision: state.mapRevision,
      command: changes.toCommand('paint')!,
    });
    const selected = editorReducer(edited, { type: 'setSelection', selection: new Set(['0,0']) });
    const resized = editorReducer(selected, { type: 'replaceMap', map: createGridMap(4, 4) });
    assert.equal(resized.selection.size, 0);
    assert.equal(resized.history.past.length, 0);
    assert.equal(resized.history.future.length, 0);
  });
});

describe('coordinates state and fitView', () => {
  test('switches coordinate display modes starting from hover by default', () => {
    let state = createEditorState(createGridMap(4, 4));
    assert.equal(state.coordinates, 'hover');
    state = editorReducer(state, { type: 'setCoordinates', mode: 'axes' });
    assert.equal(state.coordinates, 'axes');
    state = editorReducer(state, { type: 'setCoordinates', mode: 'hover' });
    assert.equal(state.coordinates, 'hover');
  });

  test('fitView reserves header space so rulers stay inside the area', () => {
    const map = createGridMap(10, 10);
    const area = { x: 20, y: 40, width: 400, height: 300 };
    const header = { width: 30, height: 22 };
    const view = fitView(map, area, header);
    assert.ok(view.x - header.width >= area.x);
    assert.ok(view.y - header.height >= area.y);
    assert.ok(view.x + map.width * view.cellSize <= area.x + area.width);
    assert.ok(view.y + map.height * view.cellSize <= area.y + area.height);
  });
});

describe('read-only effective tool', () => {
  test('allows switching between pan and laser in read-only mode, falling back to pan for edit tools', () => {
    let state = createEditorState(createGridMap(4, 4));
    state = editorReducer(state, { type: 'setTool', tool: 'brush' });
    assert.equal(effectiveTool(state, false), 'brush');
    assert.equal(effectiveTool(state, true), 'pan');

    state = editorReducer(state, { type: 'setTool', tool: 'laser' });
    assert.equal(effectiveTool(state, true), 'laser');

    state = editorReducer(state, { type: 'setTool', tool: 'pan' });
    assert.equal(effectiveTool(state, true), 'pan');
  });
});

describe('GM mode and unmask detection', () => {
  const mapWithDraftAndMask = () => {
    let map = createGridMap(3, 3);
    const draft = createLayerCommand(map, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Secret' },
    })!;
    map = applyCommand(map, draft.command);
    const mask = createLayerCommand(map, {
      kind: 'mask',
      name: { kind: 'custom', text: 'Fog' },
    })!;
    map = applyCommand(map, mask.command);
    return { map, draftId: draft.layerId, maskId: mask.layerId };
  };

  test('hides draft layers and locks mask visibility in player view', () => {
    const { map, draftId, maskId } = mapWithDraftAndMask();
    let state = createEditorState(map);
    assert.equal(state.gmMode, false);
    assert.equal(
      visibleLayers(state.map, state.hiddenLayers, false).some((l) => l.id === draftId),
      false,
    );

    state = editorReducer(state, { type: 'toggleLayerVisibility', layer: maskId });
    assert.equal(
      visibleLayers(state.map, state.hiddenLayers, false).some((l) => l.id === maskId),
      true,
    );
  });

  test('reports unmasked cells when erasing a mask in player view', () => {
    const { map, maskId } = mapWithDraftAndMask();
    let state = createEditorState(map);
    state = editorReducer(state, { type: 'setLayer', layer: maskId });
    const eraseMask = new ChangeSet(state.map);
    eraseMask.set(maskId, 1, 1, null);
    const result = applyEdit(state, {
      type: 'execute',
      revision: state.mapRevision,
      command: eraseMask.toCommand('erase'),
    });
    assert.deepEqual(result.unmasked, [{ x: 1, y: 1 }]);
  });

  test('exiting GM mode falls back from a draft layer', () => {
    const { map, draftId } = mapWithDraftAndMask();
    let state = createEditorState(map);
    state = editorReducer(state, { type: 'setGmMode', gmMode: true });
    state = editorReducer(state, { type: 'setLayer', layer: draftId });
    assert.equal(state.layer, draftId);
    state = editorReducer(state, { type: 'setGmMode', gmMode: false });
    assert.notEqual(state.layer, draftId);
  });

  const buildGmHistory = () => {
    let state = createEditorState(createGridMap(3, 3));
    state = editorReducer(state, { type: 'setGmMode', gmMode: true });

    const draft = createLayerCommand(state.map, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Ambush' },
    })!;
    state = edit(state, { type: 'execute', revision: state.mapRevision, command: draft.command });

    const draftPaint = new ChangeSet(state.map);
    draftPaint.set(draft.layerId, 0, 0, { text: '🐺', badge: '', fg: null, bg: null });
    state = edit(state, {
      type: 'execute',
      revision: state.mapRevision,
      command: draftPaint.toCommand('text'),
    });

    const mask = createLayerCommand(state.map, {
      kind: 'mask',
      name: { kind: 'custom', text: 'Fog' },
    })!;
    state = edit(state, { type: 'execute', revision: state.mapRevision, command: mask.command });

    const underMask = new ChangeSet(state.map);
    underMask.set('creature', 1, 1, { text: '👹', badge: '', fg: null, bg: null });
    state = edit(state, {
      type: 'execute',
      revision: state.mapRevision,
      command: underMask.toCommand('text'),
    });

    return { state, draftId: draft.layerId, maskId: mask.layerId };
  };

  test('player view blocks undoing masked GM edits without dropping them from history', () => {
    const { state: gmState } = buildGmHistory();
    const playerState = editorReducer(gmState, { type: 'setGmMode', gmMode: false });

    const blocked = applyEdit(playerState, { type: 'undo' });
    assert.equal(blocked.command, null);
    assert.equal(getCell(blocked.state.map, 'creature', 1, 1)?.text, '👹');

    const backInGm = editorReducer(blocked.state, { type: 'setGmMode', gmMode: true });
    const undone = applyEdit(backInGm, { type: 'undo' });
    assert.ok(undone.command);
    assert.equal(getCell(undone.state.map, 'creature', 1, 1), null);
  });

  test('player view can undo and redo its own mask erasures and stops at prior GM edits', () => {
    const { state: gmState, maskId } = buildGmHistory();
    const playerState = editorReducer(gmState, { type: 'setGmMode', gmMode: false });

    const playerUnmask = new ChangeSet(playerState.map);
    playerUnmask.set(maskId, 2, 2, null);
    const erased = applyEdit(playerState, {
      type: 'execute',
      revision: playerState.mapRevision,
      command: playerUnmask.toCommand('erase'),
    });
    assert.deepEqual(erased.unmasked, [{ x: 2, y: 2 }]);

    const undoneErase = applyEdit(erased.state, { type: 'undo' });
    assert.ok(undoneErase.command);
    assert.deepEqual(undoneErase.unmasked, []);

    const redoneErase = applyEdit(undoneErase.state, { type: 'redo' });
    assert.ok(redoneErase.command);
    assert.deepEqual(redoneErase.unmasked, [{ x: 2, y: 2 }]);

    const backToGmTop = applyEdit(redoneErase.state, { type: 'undo' }).state;
    assert.equal(nextUndoCommand(backToGmTop), null);
    const blockedAtGm = applyEdit(backToGmTop, { type: 'undo' });
    assert.equal(blockedAtGm.command, null);
    assert.equal(getCell(blockedAtGm.state.map, 'creature', 1, 1)?.text, '👹');
  });

  test('GM mode can undo GM history and exiting GM mode blocks undoing or redoing it', () => {
    const built = buildGmHistory();
    const { draftId } = built;
    let gmState = built.state;
    gmState = edit(gmState, {
      type: 'execute',
      revision: gmState.mapRevision,
      command: updateLayerCommand(gmState.map, draftId, { description: 'Note' }),
    });
    while (getCell(gmState.map, draftId, 0, 0) != null) {
      gmState = edit(gmState, { type: 'undo' });
    }
    assert.equal(nextUndoCommand(gmState)?.kind, 'addLayer');
    assert.equal(nextRedoCommand(gmState)?.kind, 'text');

    const playerState = editorReducer(gmState, { type: 'setGmMode', gmMode: false });
    assert.equal(nextUndoCommand(playerState), null);
    assert.equal(nextRedoCommand(playerState), null);
    assert.equal(applyEdit(playerState, { type: 'undo' }).command, null);
    assert.equal(applyEdit(playerState, { type: 'redo' }).command, null);

    const restoredGm = editorReducer(playerState, { type: 'setGmMode', gmMode: true });
    assert.equal(nextUndoCommand(restoredGm)?.kind, 'addLayer');
    const redone = applyEdit(restoredGm, { type: 'redo' });
    assert.ok(redone.command);
    assert.equal(getCell(redone.state.map, draftId, 0, 0)?.text, '🐺');
  });

  test('nextUndoCommand and nextRedoCommand skip stale GM entries after remote deletion', () => {
    let state = createEditorState(createGridMap(3, 3));
    const playerPaint = new ChangeSet(state.map);
    playerPaint.set('terrain', 0, 0, { text: 'P', badge: '', fg: null, bg: null });
    state = edit(state, {
      type: 'execute',
      revision: state.mapRevision,
      command: playerPaint.toCommand('text'),
    });

    state = editorReducer(state, { type: 'setGmMode', gmMode: true });
    const draft = createLayerCommand(state.map, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Temp' },
    })!;
    state = edit(state, { type: 'execute', revision: state.mapRevision, command: draft.command });
    const draftPaint = new ChangeSet(state.map);
    draftPaint.set(draft.layerId, 1, 1, { text: 'D', badge: '', fg: null, bg: null });
    state = edit(state, {
      type: 'execute',
      revision: state.mapRevision,
      command: draftPaint.toCommand('text'),
    });
    state = editorReducer(state, { type: 'setGmMode', gmMode: false });
    assert.equal(nextUndoCommand(state), null);

    const remoteWithoutDraft = {
      ...state.map,
      layers: state.map.layers.filter((layer) => layer.id !== draft.layerId),
    };
    state = editorReducer(state, { type: 'replaceMap', map: remoteWithoutDraft });

    assert.equal(nextUndoCommand(state)?.kind, 'text');
    const undone = applyEdit(state, { type: 'undo' });
    assert.ok(undone.command);
    assert.equal(getCell(undone.state.map, 'terrain', 0, 0), null);
    assert.equal(nextRedoCommand(undone.state)?.kind, 'text');
  });

  test('applyEdit rejects player execute commands targeting a draft layer', () => {
    let state = editorReducer(createEditorState(createGridMap(3, 3)), {
      type: 'setGmMode',
      gmMode: true,
    });
    const draft = createLayerCommand(state.map, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Secret' },
    })!;
    state = edit(state, { type: 'execute', revision: state.mapRevision, command: draft.command });
    const playerState = editorReducer(state, { type: 'setGmMode', gmMode: false });

    const changes = new ChangeSet(playerState.map);
    changes.set(draft.layerId, 0, 0, { text: 'X', badge: '', fg: null, bg: null });
    const result = applyEdit(playerState, {
      type: 'execute',
      revision: playerState.mapRevision,
      command: changes.toCommand('text'),
    });
    assert.equal(result.command, null);
    assert.equal(getCell(result.state.map, draft.layerId, 0, 0), null);
  });

  test('applyEdit unhides an explicitly requested target layer even when only the source changes', () => {
    let map = createGridMap(2, 2);
    const cell = { text: 'A', badge: '', fg: null, bg: null };
    const setup = new ChangeSet(map);
    setup.set('terrain', 0, 0, cell);
    setup.set('object', 0, 0, cell);
    map = applyCommand(map, setup.toCommand('paint')!);

    let state = createEditorState(map);
    state = editorReducer(state, { type: 'toggleLayerVisibility', layer: 'object' });
    assert.equal(state.hiddenLayers.has('object'), true);

    const removeSource = new ChangeSet(state.map);
    removeSource.set('terrain', 0, 0, null);
    const moved = applyEdit(state, {
      type: 'execute',
      revision: state.mapRevision,
      command: removeSource.toCommand('move'),
      layer: 'object',
    });
    assert.equal(moved.state.layer, 'object');
    assert.equal(moved.state.hiddenLayers.has('object'), false);
  });
});
