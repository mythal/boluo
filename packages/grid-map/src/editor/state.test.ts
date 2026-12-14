import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ChangeSet, applyCommand } from '../command';
import { createGridMap, getCell } from '../model';
import {
  type EditAction,
  type EditorState,
  applyEdit,
  createEditorState,
  editorReducer,
  effectiveTool,
  fitView,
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

test('switching tools selects the matching color without resetting a manual choice on refocus', () => {
  let state = createEditorState(createGridMap(3, 3), false);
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
    const custom = { id: 'notes', name: { kind: 'custom', text: 'Notes' } as const, cells: {} };
    let state = createEditorState({ ...map, layers: [...rest, custom, terrain!] }, false);
    state = editorReducer(state, { type: 'toggleLayerVisibility', layer: 'creature' });
    state = editorReducer(state, { type: 'setLayer', layer: 'terrain' });
    assert.deepEqual(
      visibleLayers(state.map, state.hiddenLayers).map(({ id }) => id),
      ['object', 'effect', 'overlay', 'notes', 'terrain'],
    );
    state = editorReducer(state, { type: 'showAllLayers' });
    assert.equal(state.hiddenLayers.size, 0);
  });

  test('switching to or editing a hidden layer reveals it', () => {
    let state = createEditorState(createGridMap(3, 3), false);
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
    let state = createEditorState(createGridMap(3, 3), false);
    state = editorReducer(state, { type: 'pickSymbol', symbol: '👹', target: 'text' });
    state = editorReducer(state, { type: 'pickSymbol', symbol: '💀', target: 'badge' });
    assert.equal(state.text, '👹');
    assert.equal(state.badge, '💀');
    assert.equal(state.tool, 'text');
    assert.equal(state.paintTarget, 'fg');
    assert.deepEqual(state.recentSymbols, []);
    state = edit(state, commitText(state, 0, 0, textStroke(state.text, state.badge), ['💀', '👹']));
    state = edit(state, commitText(state, 1, 0, textStroke('', state.badge), ['💀']));
    assert.deepEqual(state.recentSymbols, ['💀', '👹']);
  });

  test('the badge advances by one on request, starting at 1', () => {
    let state = createEditorState(createGridMap(3, 3), false);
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
  const initial = createEditorState(createGridMap(2, 2), false);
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
    let state = createEditorState(createGridMap(2, 1), false);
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
    let state = createEditorState(createGridMap(2, 1), false);
    state = editorReducer(state, { type: 'setLayer', layer: 'object' });
    const remote = { ...createGridMap(2, 1), layers: createGridMap(2, 1).layers.slice(2) };
    const next = editorReducer(state, { type: 'replaceMap', map: remote });
    assert.equal(next.map, remote);
    assert.equal(next.layer, 'effect');
  });

  test('a stroke lands on a remote update, which keeps undo for untouched cells', () => {
    const state = createEditorState(createGridMap(2, 1), false);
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
    const state = createEditorState(createGridMap(1, 1), false);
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
    const state = createEditorState(createGridMap(2, 2), false);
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
    let state = createEditorState(createGridMap(4, 4), false);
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
    let state = createEditorState(createGridMap(4, 4), false);
    assert.equal(effectiveTool(state, false), 'brush');
    assert.equal(effectiveTool(state, true), 'pan');

    state = editorReducer(state, { type: 'setTool', tool: 'laser' });
    assert.equal(effectiveTool(state, true), 'laser');

    state = editorReducer(state, { type: 'setTool', tool: 'pan' });
    assert.equal(effectiveTool(state, true), 'pan');
  });
});
