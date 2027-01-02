import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { ChangeSet, type Command, applyCommand } from '../command';
import { type GridMap, type LayerId, createGridMap, defaultLayerOf, getCell } from '../model';
import {
  createLayerCommand,
  removeLayerCommand,
  setDefaultLayerCommand,
  updateLayerCommand,
} from '../operations';
import {
  createLocalGridMapStore,
  createReadonlyGridMapStore,
  type LocalGridMapStore,
} from '../store';
import {
  type EditAction,
  type EditorAction,
  type EditorState,
  type EditorUiState,
  canApplyCommandInView,
  createEditorState,
  createEditorUiState,
  deriveEditorState,
  effectiveTool,
  fitView,
  nextRedoCommand,
  nextUndoCommand,
  resolveEditorCapabilities,
  runEditorAction,
  syncUiForView,
  visibleLayers,
} from './state';
import { type CellStroke, startTrace, traceStroke } from './stroke';

const ACTOR = { id: 'player', name: 'Player' };

class Harness {
  readonly store: LocalGridMapStore;
  ui: EditorUiState;

  constructor(map: GridMap, initialLayer?: LayerId) {
    this.store = createLocalGridMapStore(map);
    this.ui = createEditorUiState(map, initialLayer);
  }

  get state(): EditorState {
    const snapshot = this.store.getSnapshot();
    const readOnly = snapshot.isLocked;
    this.ui = syncUiForView(this.ui, snapshot.map, !readOnly);
    return deriveEditorState(this.ui, snapshot, !readOnly && this.ui.gmMode);
  }

  dispatch(action: EditorAction, readOnly = false): EditorState {
    const snapshot = this.store.getSnapshot();
    const effectiveReadOnly = snapshot.isLocked || readOnly;
    this.ui = syncUiForView(this.ui, snapshot.map, !effectiveReadOnly);
    this.ui = runEditorAction({
      ui: this.ui,
      store: this.store,
      action,
      readOnly: effectiveReadOnly,
      gmMode: !effectiveReadOnly && this.ui.gmMode,
      actor: ACTOR,
    });
    return this.state;
  }

  edit(edit: EditAction, readOnly = false): EditorState {
    return this.dispatch({ type: 'edit', edit }, readOnly);
  }
}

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
  const h = new Harness(createGridMap(3, 3));
  h.dispatch({ type: 'setGmMode', gmMode: true });
  const run = (command: Command | null) => {
    h.edit({ type: 'execute', base: h.state.map, command });
  };
  run(removeLayerCommand(h.state.map, 'creature'));
  run(setDefaultLayerCommand(h.state.map, 'object'));
  h.edit({ type: 'undo' });
  assert.equal(h.state.map.defaultLayer, 'creature');
  assert.equal(h.state.map.layers.length, 2);
  h.edit({ type: 'undo' });
  assert.equal(defaultLayerOf(h.state.map).id, 'creature');
});

test('setting the default layer can be undone and needs GM mode', () => {
  const h = new Harness(createGridMap(3, 3));
  const command = setDefaultLayerCommand(h.state.map, 'object');
  assert.equal(setDefaultLayerCommand(h.state.map, 'creature'), null);
  assert.equal(setDefaultLayerCommand(h.state.map, 'gone'), null);
  const beforeMap = h.state.map;
  h.edit({ type: 'execute', base: beforeMap, command });
  assert.equal(h.state.map, beforeMap);
  h.dispatch({ type: 'setGmMode', gmMode: true });
  h.edit({ type: 'execute', base: h.state.map, command });
  assert.equal(h.state.map.defaultLayer, 'object');
  assert.equal(h.state.layer, 'creature');
  h.edit({ type: 'undo' });
  assert.equal(h.state.map.defaultLayer, 'creature');
});

test('new maps always open with the pan tool by default', () => {
  const state = createEditorState(createGridMap(3, 3));
  assert.equal(state.tool, 'pan');
});

test('switching tools selects the matching color without resetting a manual choice on refocus', () => {
  const h = new Harness(createGridMap(3, 3));
  h.dispatch({ type: 'setTool', tool: 'text' });
  assert.equal(h.state.paintTarget, 'fg');
  h.dispatch({ type: 'setTool', tool: 'brush' });
  assert.equal(h.state.paintTarget, 'bg');
  h.dispatch({ type: 'setPaintTarget', target: 'fg' });
  h.dispatch({ type: 'setTool', tool: 'brush' });
  assert.equal(h.state.paintTarget, 'fg');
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
    const h = new Harness({ ...map, layers: [...rest, custom, terrain!] });
    h.dispatch({ type: 'toggleLayerVisibility', layer: 'creature' });
    h.dispatch({ type: 'setLayer', layer: 'terrain' });
    assert.deepEqual(
      visibleLayers(h.state.map, h.state.hiddenLayers).map(({ id }) => id),
      ['object', 'notes', 'terrain'],
    );
    h.dispatch({ type: 'showAllLayers' });
    assert.equal(h.state.hiddenLayers.size, 0);
  });

  test('switching to or editing a hidden layer reveals it', () => {
    const h = new Harness(createGridMap(3, 3));
    h.dispatch({ type: 'toggleLayerVisibility', layer: 'object' });
    assert.equal(h.state.hiddenLayers.has('object'), true);

    h.dispatch({ type: 'setLayer', layer: 'object' });
    assert.equal(h.state.layer, 'object');
    assert.equal(h.state.hiddenLayers.has('object'), false);

    h.dispatch({ type: 'toggleLayerVisibility', layer: 'object' });
    assert.equal(h.state.hiddenLayers.has('object'), true);
    const changes = new ChangeSet(h.state.map);
    changes.set('object', 0, 0, { text: '🚪', badge: '', fg: null, bg: null });
    h.edit({ type: 'execute', base: h.state.map, command: changes.toCommand('text') });
    assert.equal(h.state.hiddenLayers.has('object'), false);
  });

  test('a picked symbol goes to the text or the badge', () => {
    const h = new Harness(createGridMap(3, 3));
    h.dispatch({ type: 'pickSymbol', symbol: '👹', target: 'text' });
    h.dispatch({ type: 'pickSymbol', symbol: '💀', target: 'badge' });
    assert.equal(h.state.text, '👹 ');
    assert.equal(h.state.badge, '💀');
    assert.equal(h.state.tool, 'text');
    assert.equal(h.state.paintTarget, 'fg');
    assert.deepEqual(h.state.recentSymbols, []);
    h.edit(commitText(h.state, 0, 0, textStroke('👹', h.state.badge), ['💀', '👹']));
    h.edit(commitText(h.state, 1, 0, textStroke('', h.state.badge), ['💀']));
    assert.deepEqual(h.state.recentSymbols, ['💀', '👹']);
    h.dispatch({ type: 'pickSymbol', symbol: '┌', target: 'text' });
    assert.equal(h.state.text, '┌');
  });

  test('setFacing rewrites the first line and pickSymbol preserves facing for non-wall symbols', () => {
    const h = new Harness(createGridMap(3, 3, 'square'));
    h.dispatch({ type: 'setFacing', facing: 'NE' });
    assert.equal(h.state.text, '[↗]');
    assert.equal(h.state.tool, 'text');
    assert.equal(h.state.paintTarget, 'fg');

    h.dispatch({ type: 'pickSymbol', symbol: '🐺', target: 'text' });
    assert.equal(h.state.text, '🐺 [↗]');

    h.dispatch({ type: 'setFacing', facing: 'S' });
    assert.equal(h.state.text, '🐺 [↓]');

    h.dispatch({ type: 'pickSymbol', symbol: '┌', target: 'text' });
    assert.equal(h.state.text, '┌');

    h.dispatch({ type: 'setText', text: '🧙 首领 [←]\nHP 20' });
    h.dispatch({ type: 'setFacing', facing: null });
    assert.equal(h.state.text, '🧙 首领\nHP 20');
  });

  test('the badge advances by one on request, starting at 1', () => {
    const h = new Harness(createGridMap(3, 3));
    h.dispatch({ type: 'incrementBadge' });
    assert.equal(h.state.badge, '1');
    h.dispatch({ type: 'incrementBadge' });
    assert.equal(h.state.badge, '2');
    h.dispatch({ type: 'setBadge', badge: 'A' });
    h.dispatch({ type: 'incrementBadge' });
    assert.equal(h.state.badge, 'B');
  });
});

test('execute rejects a command built on a stale map reference', () => {
  const h = new Harness(createGridMap(2, 2));
  const first = new ChangeSet(h.state.map);
  first.set(h.state.layer, 0, 0, { text: 'A', badge: '', fg: null, bg: null });
  h.edit({ type: 'execute', base: h.state.map, command: first.toCommand('text') });
  const paintedMap = h.state.map;

  const pending = new ChangeSet(paintedMap);
  pending.set(h.state.layer, 1, 1, { text: '👹', badge: '', fg: null, bg: null });
  const pendingCmd = pending.toCommand('text')!;
  h.edit({ type: 'undo' });
  const afterUndo = h.state.map;

  assert.equal(h.store.execute(paintedMap, pendingCmd), null);
  h.edit({ type: 'execute', base: paintedMap, command: pendingCmd });
  assert.equal(h.state.map, afterUndo);
  assert.equal(getCell(h.state.map, h.state.layer, 1, 1), null);
});

describe('external store and sync', () => {
  const text = (value: string) => ({ text: value, badge: '', fg: null, bg: null });

  test('readonly store caches snapshot per map reference and ignores edits', () => {
    let map = createGridMap(2, 2);
    const listeners = new Set<() => void>();
    const store = createReadonlyGridMapStore(
      () => map,
      (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    );
    const first = store.getSnapshot();
    assert.equal(store.getSnapshot(), first);

    const changes = new ChangeSet(map);
    changes.set('terrain', 0, 0, text('X'));
    const ui = createEditorUiState(map);
    const nextUi = runEditorAction({
      ui,
      store,
      action: {
        type: 'edit',
        edit: { type: 'execute', base: map, command: changes.toCommand('text') },
      },
      readOnly: false,
      gmMode: false,
      actor: ACTOR,
    });
    assert.equal(nextUi, ui);
    assert.equal(store.getSnapshot(), first);

    map = applyCommand(map, changes.toCommand('text')!);
    for (const listener of listeners) listener();
    const second = store.getSnapshot();
    assert.notEqual(second, first);
    assert.equal(second.map, map);
    assert.equal(store.getSnapshot(), second);
  });

  test('replacing the map derives a valid layer fallback', () => {
    const h = new Harness(createGridMap(2, 1));
    h.dispatch({ type: 'setLayer', layer: 'object' });
    const remote = { ...createGridMap(2, 1), layers: createGridMap(2, 1).layers.slice(2) };
    h.store.replaceMap(remote);
    assert.equal(h.state.map, remote);
    assert.equal(h.state.layer, 'creature');
  });

  test('a stroke lands on a remote update mid-stroke without dropping, and keeps undo for untouched cells', () => {
    const h = new Harness(createGridMap(2, 1), 'terrain');
    const first = new ChangeSet(h.state.map);
    first.set('terrain', 0, 0, text('A'));
    h.edit({ type: 'execute', base: h.state.map, command: first.toCommand('text') });
    const second = new ChangeSet(h.state.map);
    second.set('terrain', 1, 0, text('B'));
    h.edit({ type: 'execute', base: h.state.map, command: second.toCommand('text') });
    h.edit({ type: 'undo' });

    const strokeStartedBeforeRemote = commitText(h.state, 1, 0, textStroke('L'));

    const remoteChanges = new ChangeSet(h.state.map);
    remoteChanges.set('terrain', 0, 0, text('R'));
    const remote = applyCommand(h.state.map, remoteChanges.toCommand('paint')!);
    h.store.replaceMap(remote);

    h.edit(strokeStartedBeforeRemote);
    assert.equal(getCell(h.state.map, 'terrain', 1, 0)?.text, 'L');
    assert.equal(getCell(h.state.map, 'terrain', 0, 0)?.text, 'R');
    h.edit({ type: 'undo' });
    assert.equal(getCell(h.state.map, 'terrain', 1, 0), null);
    assert.equal(getCell(h.state.map, 'terrain', 0, 0)?.text, 'R');

    // Undoing A would wipe out R, so the entry is dropped.
    h.edit({ type: 'undo' });
    assert.equal(h.state.history.past.length, 0);
    assert.equal(getCell(h.state.map, 'terrain', 0, 0)?.text, 'R');

    h.edit({ type: 'redo' });
    assert.equal(getCell(h.state.map, 'terrain', 1, 0)?.text, 'L');
  });

  test('a separately decoded copy of the working map preserves undo history and map reference', () => {
    const h = new Harness(createGridMap(1, 1));
    const changes = new ChangeSet(h.state.map);
    changes.set('terrain', 0, 0, text('A'));
    h.edit({ type: 'execute', base: h.state.map, command: changes.toCommand('paint')! });
    const prevMap = h.state.map;
    h.store.replaceMap(structuredClone(prevMap));
    assert.equal(h.state.map, prevMap);
    h.edit({ type: 'undo' });
    assert.equal(getCell(h.state.map, 'terrain', 0, 0), null);
  });

  test('replacing with a resized map clears undo history and derives empty selection', () => {
    const h = new Harness(createGridMap(2, 2));
    const changes = new ChangeSet(h.state.map);
    changes.set('terrain', 0, 0, text('A'));
    h.edit({ type: 'execute', base: h.state.map, command: changes.toCommand('paint')! });
    h.dispatch({ type: 'setSelection', selection: new Set(['0,0']) });
    assert.equal(h.state.selection.size, 1);

    h.store.replaceMap(createGridMap(4, 4));
    assert.equal(h.state.selection.size, 0);
    assert.equal(h.state.history.past.length, 0);
    assert.equal(h.state.history.future.length, 0);

    // Resizing back to original dimensions does not resurrect the old selection.
    h.store.replaceMap(createGridMap(2, 2));
    assert.equal(h.state.selection.size, 0);
  });
});

describe('coordinates state and fitView', () => {
  test('switches coordinate display modes starting from hover by default', () => {
    const h = new Harness(createGridMap(4, 4));
    assert.equal(h.state.coordinates, 'hover');
    h.dispatch({ type: 'setCoordinates', mode: 'axes' });
    assert.equal(h.state.coordinates, 'axes');
    h.dispatch({ type: 'setCoordinates', mode: 'hover' });
    assert.equal(h.state.coordinates, 'hover');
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
    const h = new Harness(createGridMap(4, 4));
    h.dispatch({ type: 'setTool', tool: 'brush' });
    assert.equal(effectiveTool(h.state, false), 'brush');
    assert.equal(effectiveTool(h.state, true), 'pan');

    h.dispatch({ type: 'setTool', tool: 'laser' });
    assert.equal(effectiveTool(h.state, true), 'laser');

    h.dispatch({ type: 'setTool', tool: 'pan' });
    assert.equal(effectiveTool(h.state, true), 'pan');
  });
});

describe('GM mode and unmask logging', () => {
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
    const h = new Harness(map);
    assert.equal(h.state.gmMode, false);
    assert.equal(
      visibleLayers(h.state.map, h.state.hiddenLayers, false).some((l) => l.id === draftId),
      false,
    );

    h.dispatch({ type: 'toggleLayerVisibility', layer: maskId });
    assert.equal(
      visibleLayers(h.state.map, h.state.hiddenLayers, false).some((l) => l.id === maskId),
      true,
    );
  });

  test('canApplyCommandInView blocks player edits under a mask cell', () => {
    const { map } = mapWithDraftAndMask();
    const h = new Harness(map);
    const changes = new ChangeSet(h.state.map);
    changes.set('creature', 1, 1, { text: 'X', badge: '', fg: null, bg: null });
    const command = changes.toCommand('text')!;

    assert.equal(canApplyCommandInView(h.state.map, command, false), false);
    assert.equal(canApplyCommandInView(h.state.map, command, true), true);

    const beforeMap = h.state.map;
    h.edit({ type: 'execute', base: beforeMap, command });
    assert.equal(h.state.map, beforeMap);
    assert.equal(getCell(h.state.map, 'creature', 1, 1), null);
  });

  test('logs unmasked cells on execute, undo, and redo in player view', () => {
    const { map, maskId } = mapWithDraftAndMask();
    const h = new Harness(map);
    h.dispatch({ type: 'setLayer', layer: maskId });

    // Erase mask cell (1,1) -> unmasked!
    const eraseMask = new ChangeSet(h.state.map);
    eraseMask.set(maskId, 1, 1, null);
    h.edit({ type: 'execute', base: h.state.map, command: eraseMask.toCommand('erase') });
    assert.equal(h.state.map.log.length, 1);
    assert.deepEqual(h.state.map.log[0]?.action, {
      kind: 'unmask',
      count: 1,
      bounds: { x0: 1, y0: 1, x1: 1, y1: 1 },
    });

    // Repaint mask at (1,1), then undo that paint -> undoing a mask paint unmasks (1,1) and logs!
    const paintMask = new ChangeSet(h.state.map);
    paintMask.set(maskId, 1, 1, { text: '', badge: '', fg: null, bg: '#000000' });
    h.edit({ type: 'execute', base: h.state.map, command: paintMask.toCommand('paint') });
    const logCountBeforeUndo = h.state.map.log.length;
    const prevCount =
      h.state.map.log.at(-1)?.action.kind === 'unmask' ? h.state.map.log.at(-1)!.action : null;

    // Clear log to observe the undo unmask entry distinctly.
    h.store.replaceMap({ ...h.state.map, log: [] }, h.state.history);
    assert.equal(logCountBeforeUndo, 1);
    assert.ok(prevCount != null);

    h.edit({ type: 'undo' });
    assert.equal(h.state.map.log.length, 1);
    assert.deepEqual(h.state.map.log[0]?.action, {
      kind: 'unmask',
      count: 1,
      bounds: { x0: 1, y0: 1, x1: 1, y1: 1 },
    });

    // Redo puts the mask back (no unmask), undo removes the erase, then redo erases again (unmasks).
    h.store.replaceMap({ ...h.state.map, log: [] }, h.state.history);
    h.edit({ type: 'redo' });
    assert.equal(h.state.map.log.length, 0);

    // Undo mask paint (back to erased), undo erase (mask restored), redo erase -> logs unmask!
    h.edit({ type: 'undo' });
    h.edit({ type: 'undo' });
    h.store.replaceMap({ ...h.state.map, log: [] }, h.state.history);
    h.edit({ type: 'redo' });
    assert.equal(h.state.map.log.length, 1);
    assert.deepEqual(h.state.map.log[0]?.action, {
      kind: 'unmask',
      count: 1,
      bounds: { x0: 1, y0: 1, x1: 1, y1: 1 },
    });
  });

  test('exiting GM mode falls back from a draft layer', () => {
    const { map, draftId } = mapWithDraftAndMask();
    const h = new Harness(map);
    h.dispatch({ type: 'setGmMode', gmMode: true });
    h.dispatch({ type: 'setLayer', layer: draftId });
    assert.equal(h.state.layer, draftId);
    h.dispatch({ type: 'setGmMode', gmMode: false });
    assert.notEqual(h.state.layer, draftId);
  });

  const buildGmHistory = () => {
    const h = new Harness(createGridMap(3, 3));
    h.dispatch({ type: 'setGmMode', gmMode: true });

    const draft = createLayerCommand(h.state.map, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Ambush' },
    })!;
    h.edit({ type: 'execute', base: h.state.map, command: draft.command });

    const draftPaint = new ChangeSet(h.state.map);
    draftPaint.set(draft.layerId, 0, 0, { text: '🐺', badge: '', fg: null, bg: null });
    h.edit({ type: 'execute', base: h.state.map, command: draftPaint.toCommand('text') });

    const mask = createLayerCommand(h.state.map, {
      kind: 'mask',
      name: { kind: 'custom', text: 'Fog' },
    })!;
    h.edit({ type: 'execute', base: h.state.map, command: mask.command });

    const underMask = new ChangeSet(h.state.map);
    underMask.set('creature', 1, 1, { text: '👹', badge: '', fg: null, bg: null });
    h.edit({ type: 'execute', base: h.state.map, command: underMask.toCommand('text') });

    return { h, draftId: draft.layerId, maskId: mask.layerId };
  };

  test('player view blocks undoing masked GM edits without dropping them from history', () => {
    const { h } = buildGmHistory();
    h.dispatch({ type: 'setGmMode', gmMode: false });

    const beforeUndo = h.state.map;
    h.edit({ type: 'undo' });
    assert.equal(h.state.map, beforeUndo);
    assert.equal(getCell(h.state.map, 'creature', 1, 1)?.text, '👹');

    h.dispatch({ type: 'setGmMode', gmMode: true });
    h.edit({ type: 'undo' });
    assert.equal(getCell(h.state.map, 'creature', 1, 1), null);
  });

  test('player view can undo and redo its own mask erasures and stops at prior GM edits', () => {
    const { h, maskId } = buildGmHistory();
    h.dispatch({ type: 'setGmMode', gmMode: false });

    const playerUnmask = new ChangeSet(h.state.map);
    playerUnmask.set(maskId, 2, 2, null);
    h.edit({ type: 'execute', base: h.state.map, command: playerUnmask.toCommand('erase') });
    assert.equal(h.state.map.log.at(-1)?.action.kind, 'unmask');

    h.edit({ type: 'undo' });
    assert.ok(getCell(h.state.map, maskId, 2, 2) != null);

    h.edit({ type: 'redo' });
    assert.equal(getCell(h.state.map, maskId, 2, 2), null);

    h.edit({ type: 'undo' });
    assert.equal(nextUndoCommand(h.state), null);
    const beforeBlocked = h.state.map;
    h.edit({ type: 'undo' });
    assert.equal(h.state.map, beforeBlocked);
    assert.equal(getCell(h.state.map, 'creature', 1, 1)?.text, '👹');
  });

  test('GM mode can undo GM history and exiting GM mode blocks undoing or redoing it', () => {
    const { h, draftId } = buildGmHistory();
    h.edit({
      type: 'execute',
      base: h.state.map,
      command: updateLayerCommand(h.state.map, draftId, { description: 'Note' }),
    });
    while (getCell(h.state.map, draftId, 0, 0) != null) {
      h.edit({ type: 'undo' });
    }
    assert.equal(nextUndoCommand(h.state)?.kind, 'addLayer');
    assert.equal(nextRedoCommand(h.state)?.kind, 'text');

    h.dispatch({ type: 'setGmMode', gmMode: false });
    assert.equal(nextUndoCommand(h.state), null);
    assert.equal(nextRedoCommand(h.state), null);
    const frozen = h.state.map;
    h.edit({ type: 'undo' });
    h.edit({ type: 'redo' });
    assert.equal(h.state.map, frozen);

    h.dispatch({ type: 'setGmMode', gmMode: true });
    assert.equal(nextUndoCommand(h.state)?.kind, 'addLayer');
    h.edit({ type: 'redo' });
    assert.equal(getCell(h.state.map, draftId, 0, 0)?.text, '🐺');
  });

  test('nextUndoCommand and nextRedoCommand skip stale GM entries after remote deletion', () => {
    const h = new Harness(createGridMap(3, 3));
    const playerPaint = new ChangeSet(h.state.map);
    playerPaint.set('terrain', 0, 0, { text: 'P', badge: '', fg: null, bg: null });
    h.edit({ type: 'execute', base: h.state.map, command: playerPaint.toCommand('text') });

    h.dispatch({ type: 'setGmMode', gmMode: true });
    const draft = createLayerCommand(h.state.map, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Temp' },
    })!;
    h.edit({ type: 'execute', base: h.state.map, command: draft.command });
    const draftPaint = new ChangeSet(h.state.map);
    draftPaint.set(draft.layerId, 1, 1, { text: 'D', badge: '', fg: null, bg: null });
    h.edit({ type: 'execute', base: h.state.map, command: draftPaint.toCommand('text') });
    h.dispatch({ type: 'setGmMode', gmMode: false });
    assert.equal(nextUndoCommand(h.state), null);

    const remoteWithoutDraft = {
      ...h.state.map,
      layers: h.state.map.layers.filter((layer) => layer.id !== draft.layerId),
    };
    h.store.replaceMap(remoteWithoutDraft);

    assert.equal(nextUndoCommand(h.state)?.kind, 'text');
    h.edit({ type: 'undo' });
    assert.equal(getCell(h.state.map, 'terrain', 0, 0), null);
    assert.equal(nextRedoCommand(h.state)?.kind, 'text');
  });

  test('runEditorAction rejects player execute commands targeting a draft layer', () => {
    const h = new Harness(createGridMap(3, 3));
    h.dispatch({ type: 'setGmMode', gmMode: true });
    const draft = createLayerCommand(h.state.map, {
      kind: 'draft',
      name: { kind: 'custom', text: 'Secret' },
    })!;
    h.edit({ type: 'execute', base: h.state.map, command: draft.command });
    h.dispatch({ type: 'setGmMode', gmMode: false });

    const changes = new ChangeSet(h.state.map);
    changes.set(draft.layerId, 0, 0, { text: 'X', badge: '', fg: null, bg: null });
    const before = h.state.map;
    h.edit({ type: 'execute', base: before, command: changes.toCommand('text') });
    assert.equal(h.state.map, before);
    assert.equal(getCell(h.state.map, draft.layerId, 0, 0), null);
  });

  test('runEditorAction unhides an explicitly requested target layer even when only the source changes', () => {
    let map = createGridMap(2, 2);
    const cell = { text: 'A', badge: '', fg: null, bg: null };
    const setup = new ChangeSet(map);
    setup.set('terrain', 0, 0, cell);
    setup.set('object', 0, 0, cell);
    map = applyCommand(map, setup.toCommand('paint')!);

    const h = new Harness(map);
    h.dispatch({ type: 'toggleLayerVisibility', layer: 'object' });
    assert.equal(h.state.hiddenLayers.has('object'), true);

    const removeSource = new ChangeSet(h.state.map);
    removeSource.set('terrain', 0, 0, null);
    h.edit({
      type: 'execute',
      base: h.state.map,
      command: removeSource.toCommand('move'),
      layer: 'object',
    });
    assert.equal(h.state.layer, 'object');
    assert.equal(h.state.hiddenLayers.has('object'), false);
  });

  test('locking or switching to a read-only store keeps GM view active when canViewGm is true and hides resize', () => {
    const { map, draftId } = mapWithDraftAndMask();
    const h = new Harness(map);
    h.dispatch({ type: 'setGmMode', gmMode: true });
    h.dispatch({ type: 'setLayer', layer: draftId });

    // Lock the store while canViewGm remains true.
    h.store.setLocked(true);
    const lockedCaps = resolveEditorCapabilities(
      h.store,
      h.store.getSnapshot(),
      false,
      true,
      h.ui.gmMode,
    );
    assert.equal(lockedCaps.effectiveReadOnly, true);
    assert.equal(lockedCaps.effectiveGmMode, true);
    assert.equal(lockedCaps.canResize, false);

    const syncedLocked = syncUiForView(h.ui, h.store.getSnapshot().map, lockedCaps.canViewGm);
    assert.equal(syncedLocked.gmMode, true);
    const derivedLocked = deriveEditorState(
      syncedLocked,
      h.store.getSnapshot(),
      lockedCaps.effectiveGmMode,
    );
    assert.equal(derivedLocked.gmMode, true);
    assert.equal(derivedLocked.layer, draftId);

    // Edits are rejected while locked even though GM mode remains visible.
    const changes = new ChangeSet(h.store.getSnapshot().map);
    changes.set(draftId, 0, 0, { text: 'X', badge: '', fg: null, bg: null });
    const beforeLocked = h.store.getSnapshot().map;
    runEditorAction({
      ui: syncedLocked,
      store: h.store,
      action: {
        type: 'edit',
        edit: { type: 'execute', base: beforeLocked, command: changes.toCommand('text') },
      },
      readOnly: lockedCaps.effectiveReadOnly,
      canViewGm: lockedCaps.canViewGm,
      gmMode: lockedCaps.effectiveGmMode,
      actor: ACTOR,
    });
    assert.equal(h.store.getSnapshot().map, beforeLocked);

    // Switching to a read-only store (e.g. replay) also preserves GM view when canViewGm is true.
    const replayStore = createReadonlyGridMapStore(
      () => map,
      () => () => {},
    );
    const replayCaps = resolveEditorCapabilities(
      replayStore,
      replayStore.getSnapshot(),
      false,
      true,
      syncedLocked.gmMode,
    );
    assert.equal(replayCaps.effectiveReadOnly, true);
    assert.equal(replayCaps.effectiveGmMode, true);
    assert.equal(replayCaps.canResize, false);

    // Entering GM mode anew while read-only is refused even when canViewGm is true (cannot log).
    const playerUi = createEditorUiState(map);
    const attemptedGm = runEditorAction({
      ui: playerUi,
      store: replayStore,
      action: { type: 'setGmMode', gmMode: true },
      readOnly: false,
      canViewGm: true,
      gmMode: false,
      actor: ACTOR,
    });
    assert.equal(attemptedGm.gmMode, false);

    // Losing GM view permission exits GM mode and falls back from the draft layer.
    const revokedCaps = resolveEditorCapabilities(
      h.store,
      h.store.getSnapshot(),
      false,
      false,
      syncedLocked.gmMode,
    );
    assert.equal(revokedCaps.effectiveGmMode, false);
    const syncedRevoked = syncUiForView(
      syncedLocked,
      h.store.getSnapshot().map,
      revokedCaps.canViewGm,
    );
    assert.equal(syncedRevoked.gmMode, false);
    assert.notEqual(syncedRevoked.layer, draftId);

    // Omitting canViewGm defaults to !effectiveReadOnly.
    const defaultReadOnlyCaps = resolveEditorCapabilities(
      h.store,
      h.store.getSnapshot(),
      true,
      undefined,
      true,
    );
    assert.equal(defaultReadOnlyCaps.canViewGm, false);
    assert.equal(defaultReadOnlyCaps.effectiveGmMode, false);
  });
});
