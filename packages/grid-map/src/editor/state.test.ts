import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ChangeSet } from '../command';
import { createGridMap, getCell } from '../model';
import { createEditorState, editorReducer, visibleLayers } from './state';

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
    state = editorReducer(state, {
      type: 'execute',
      base: state.map,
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
    assert.deepEqual(state.recentSymbols, []);
    const changes = new ChangeSet(state.map);
    changes.set(state.layer, 0, 0, { text: state.text, badge: state.badge, fg: null, bg: null });
    state = editorReducer(state, {
      type: 'commitStroke',
      base: state.map,
      command: changes.toCommand('text')!,
      symbols: ['💀', '👹'],
    });
    const next = new ChangeSet(state.map);
    next.set(state.layer, 1, 0, { text: '', badge: state.badge, fg: null, bg: null });
    state = editorReducer(state, {
      type: 'commitStroke',
      base: state.map,
      command: next.toCommand('text')!,
      symbols: ['💀'],
    });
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

test('a stroke on a previous map cannot change the current map, history, or recent symbols', () => {
  const initial = createEditorState(createGridMap(2, 2), false);
  const first = new ChangeSet(initial.map);
  first.set(initial.layer, 0, 0, { text: 'A', badge: '', fg: null, bg: null });
  const painted = editorReducer(initial, {
    type: 'execute',
    base: initial.map,
    command: first.toCommand('text'),
  });

  const pending = new ChangeSet(painted.map);
  pending.set(painted.layer, 0, 0, { text: '👹', badge: '', fg: null, bg: null });
  const undone = editorReducer(painted, { type: 'undo' });
  const attempted = editorReducer(undone, {
    type: 'commitStroke',
    base: painted.map,
    command: pending.toCommand('text')!,
    symbols: ['👹'],
  });
  assert.equal(getCell(attempted.map, painted.layer, 0, 0), null);
  assert.deepEqual(attempted.history, undone.history);
  assert.deepEqual(attempted.recentSymbols, []);
});
