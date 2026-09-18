import assert from 'node:assert/strict';
import test from 'node:test';
import { planPaneDropCommands, type PaneDragSource, type PaneDropTarget } from './drag';
import { applyPaneWorkspaceCommandsOrThrow } from './workspace';
import type { PaneWorkspace } from './workspace.types';

const createWorkspace = (...groups: string[][]): PaneWorkspace<string> => ({
  panes: Object.fromEntries(groups.flat().map((id) => [id, { id, target: id }])),
  columns: groups.map((ids, index) => ({
    id: `column-${index}`,
    width: 1,
    collapsed: false,
    tiles: ids.map((paneId, index) => ({ paneId, weight: index + 1, collapsed: false })),
  })),
  transient: [],
  focusedPaneId: groups[0]?.[0] ?? null,
});
const order = (workspace: PaneWorkspace<string>) =>
  workspace.columns.map((column) => column.tiles.map((tile) => tile.paneId));
const drop = (workspace: PaneWorkspace<string>, source: PaneDragSource, target: PaneDropTarget) => {
  const commands = planPaneDropCommands(
    workspace,
    source,
    target,
    workspace.columns.length,
    () => 'new-column',
  );
  assert.ok(commands);
  const next = applyPaneWorkspaceCommandsOrThrow(workspace, commands);
  assert.equal(next.focusedPaneId, source.paneId);
  return next;
};

test('moving a top pane horizontally leaves the rest of its column in place', () => {
  const workspace = createWorkspace(['a', 'b'], ['c'], ['d']);
  const next = drop(
    workspace,
    { paneId: 'a', columnId: 'column-0' },
    { kind: 'column-gap', index: 3 },
  );
  assert.deepEqual(order(next), [['b'], ['c'], ['d'], ['a']]);
});

test('reorders any pane upward or downward, preserving its weight', () => {
  const workspace = createWorkspace(['a', 'b', 'c', 'd']);
  for (const { paneId, index, expected } of [
    { paneId: 'd', index: 0, expected: ['d', 'a', 'b', 'c'] },
    { paneId: 'd', index: 1, expected: ['a', 'd', 'b', 'c'] },
    { paneId: 'b', index: 3, expected: ['a', 'c', 'b', 'd'] },
    { paneId: 'b', index: 4, expected: ['a', 'c', 'd', 'b'] },
    { paneId: 'a', index: 3, expected: ['b', 'c', 'a', 'd'] },
  ]) {
    const next = drop(
      workspace,
      { paneId, columnId: 'column-0' },
      { kind: 'tile-gap', columnId: 'column-0', index },
    );
    assert.deepEqual(order(next), [expected]);
    for (const tile of next.columns[0]!.tiles) {
      assert.deepEqual(
        tile,
        workspace.columns[0]!.tiles.find((original) => original.paneId === tile.paneId),
      );
    }
  }
});

test('inserts a tile above, between, or below panes in another column without resizing its neighbors', () => {
  const workspace = createWorkspace(['a', 'b'], ['c', 'd']);
  for (const index of [0, 1, 2]) {
    const next = drop(
      workspace,
      { paneId: 'b', columnId: 'column-0' },
      { kind: 'tile-gap', columnId: 'column-1', index },
    );
    const expected = [...workspace.columns[1]!.tiles];
    expected.splice(index, 0, workspace.columns[0]!.tiles[1]!);
    assert.deepEqual(next.columns[1]!.tiles, expected);
    assert.deepEqual(order(next)[0], ['a']);
  }
});

test('moving a top pane into another column leaves its siblings in place', () => {
  const workspace = createWorkspace(['a', 'b'], ['c', 'd']);
  for (const index of [0, 1, 2]) {
    const next = drop(
      workspace,
      { paneId: 'a', columnId: 'column-0' },
      { kind: 'tile-gap', columnId: 'column-1', index },
    );
    const expected = [...workspace.columns[1]!.tiles];
    expected.splice(index, 0, workspace.columns[0]!.tiles[0]!);
    assert.deepEqual(next.columns[1]!.tiles, expected);
    assert.deepEqual(order(next)[0], ['b']);
  }
});

test('moving a sole pane horizontally preserves its column and handles removal indexes', () => {
  const workspace = createWorkspace(['a'], ['b', 'c'], ['d']);
  const next = drop(
    workspace,
    { paneId: 'a', columnId: 'column-0' },
    { kind: 'column-gap', index: 3 },
  );
  assert.deepEqual(order(next), [['b', 'c'], ['d'], ['a']]);
  assert.equal(next.columns[2], workspace.columns[0]);
  for (const index of [0, 1])
    assert.equal(
      planPaneDropCommands(
        workspace,
        { paneId: 'a', columnId: 'column-0' },
        { kind: 'column-gap', index },
        3,
      ),
      null,
    );
  const merged = drop(
    workspace,
    { paneId: 'a', columnId: 'column-0' },
    { kind: 'tile-gap', columnId: 'column-1', index: 1 },
  );
  assert.deepEqual(order(merged), [['b', 'a', 'c'], ['d']]);
});

test('extracts a lower tile to a new column', () => {
  const next = drop(
    createWorkspace(['a', 'b'], ['c']),
    { paneId: 'b', columnId: 'column-0' },
    { kind: 'column-gap', index: 1 },
  );
  assert.deepEqual(order(next), [['a'], ['b'], ['c']]);
});

test('ignores unchanged positions and unavailable drop targets', () => {
  const workspace = createWorkspace(['a', 'b', 'c'], ['d']);
  const source: PaneDragSource = { paneId: 'b', columnId: 'column-0' };
  for (const index of [1, 2]) {
    assert.equal(
      planPaneDropCommands(workspace, source, { kind: 'tile-gap', columnId: 'column-0', index }, 2),
      null,
    );
  }
  assert.equal(
    planPaneDropCommands(
      workspace,
      source,
      { kind: 'tile-gap', columnId: 'column-1', index: 0 },
      1,
    ),
    null,
  );
  assert.equal(
    planPaneDropCommands(workspace, source, { kind: 'tile-gap', columnId: 'missing', index: 0 }, 2),
    null,
  );
  assert.equal(
    planPaneDropCommands(
      workspace,
      source,
      { kind: 'tile-gap', columnId: 'column-1', index: 2 },
      2,
    ),
    null,
  );
  assert.equal(
    planPaneDropCommands(
      workspace,
      { ...source, paneId: 'missing' },
      { kind: 'column-gap', index: 2 },
      2,
    ),
    null,
  );
});
