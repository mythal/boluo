import assert from 'node:assert/strict';
import test from 'node:test';
import { applyPaneWorkspaceCommandsOrThrow, emptyPaneWorkspace } from './pane-workspace';
import {
  planOpenPane,
  planPaneDropCommands,
  planTogglePane,
} from './pane-workspace-actions';
import type { PaneColumnId, PaneId, PaneWorkspace } from './pane-workspace.types';

const openPane = (
  workspace: PaneWorkspace,
  paneId: PaneId,
  columnId: PaneColumnId,
  index?: number,
): PaneWorkspace =>
  applyPaneWorkspaceCommandsOrThrow(workspace, [
    {
      type: 'OPEN_PANE',
      pane: { id: paneId, target: { type: 'CHANNEL', channelId: paneId } },
      destination: { type: 'NEW_COLUMN', columnId, index },
    },
  ]);

test('showing an existing pane alone preserves its identity', () => {
  let workspace = applyPaneWorkspaceCommandsOrThrow(emptyPaneWorkspace(), [
    {
      type: 'OPEN_PANE',
      pane: { id: 'first', target: { type: 'CHANNEL', channelId: 'first-channel' } },
      destination: { type: 'NEW_COLUMN', columnId: 'first-column' },
    },
    {
      type: 'OPEN_PANE',
      pane: { id: 'second', target: { type: 'CHANNEL', channelId: 'second-channel' } },
      destination: { type: 'NEW_COLUMN', columnId: 'second-column' },
    },
  ]);

  workspace = applyPaneWorkspaceCommandsOrThrow(
    workspace,
    planOpenPane(
      workspace,
      { type: 'CHANNEL', channelId: 'first-channel' },
      { type: 'NEW_COLUMN' },
      { sourcePaneId: null, canOpenNewColumn: false },
    )!,
  );

  assert.deepEqual(Object.keys(workspace.panes), ['first']);
  assert.equal(workspace.columns[0]?.tiles[0]?.paneId, 'first');
  assert.equal(workspace.focusedPaneId, 'first');
});

test('replace intent uses the pane where the operation originated', () => {
  let workspace = openPane(emptyPaneWorkspace(), 'first', 'first-column');
  workspace = openPane(workspace, 'second', 'second-column');

  const commands = planOpenPane(
    workspace,
    { type: 'HELP' },
    { type: 'REPLACE' },
    { sourcePaneId: 'first', canOpenNewColumn: true },
  );
  assert.ok(commands);
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, commands);

  assert.equal(workspace.panes[workspace.columns[0]!.tiles[0]!.paneId]!.target.type, 'HELP');
  assert.deepEqual(workspace.panes.second?.target, { type: 'CHANNEL', channelId: 'second' });
});

test('new column intent can place a pane beside its originating pane', () => {
  let workspace = openPane(emptyPaneWorkspace(), 'first', 'first-column');
  workspace = openPane(workspace, 'second', 'second-column');

  const commands = planOpenPane(
    workspace,
    { type: 'HELP' },
    { type: 'NEW_COLUMN', placement: { paneId: 'first', side: 'RIGHT' } },
    { sourcePaneId: null, canOpenNewColumn: true },
  );
  assert.ok(commands);
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, commands);

  assert.equal(workspace.columns.length, 3);
  assert.equal(workspace.columns[0]!.id, 'first-column');
  assert.equal(workspace.panes[workspace.columns[1]!.tiles[0]!.paneId]!.target.type, 'HELP');
  assert.equal(workspace.columns[2]!.id, 'second-column');
});

test('split intent can open above any tile in a column', () => {
  let workspace = openPane(emptyPaneWorkspace(), 'upper', 'column');
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, [
    {
      type: 'OPEN_PANE',
      pane: { id: 'middle', target: { type: 'SETTINGS' } },
      destination: { type: 'COLUMN', columnId: 'column', index: 1 },
    },
  ]);

  const commands = planOpenPane(
    workspace,
    { type: 'HELP' },
    { type: 'SPLIT', side: 'ABOVE', ratio: '1/3' },
    { sourcePaneId: 'middle', canOpenNewColumn: true },
  );
  assert.ok(commands);
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, commands);

  assert.deepEqual(
    workspace.columns[0]!.tiles.map((tile) => tile.weight),
    [1, 1, 2],
  );
  assert.equal(workspace.panes[workspace.columns[0]!.tiles[1]!.paneId]!.target.type, 'HELP');
});

test('show-below moves a lower tile into a new column before opening below it', () => {
  let workspace = openPane(emptyPaneWorkspace(), 'upper', 'column');
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, [
    {
      type: 'OPEN_PANE',
      pane: { id: 'lower', target: { type: 'SETTINGS' } },
      destination: { type: 'COLUMN', columnId: 'column', index: 1 },
    },
  ]);

  const commands = planOpenPane(
    workspace,
    { type: 'HELP' },
    { type: 'SHOW_BELOW', ratio: '2/3' },
    { sourcePaneId: 'lower', canOpenNewColumn: true },
  );
  assert.ok(commands);
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, commands);

  assert.equal(workspace.columns.length, 2);
  assert.deepEqual(workspace.columns[1]!.tiles.map((tile) => tile.weight), [1, 2]);
  assert.equal(workspace.columns[1]!.tiles[0]!.paneId, 'lower');
  assert.equal(workspace.panes[workspace.columns[1]!.tiles[1]!.paneId]!.target.type, 'HELP');
});

test('show-below replaces the existing tile below the source', () => {
  let workspace = openPane(emptyPaneWorkspace(), 'upper', 'column');
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, [
    {
      type: 'OPEN_PANE',
      pane: { id: 'old-lower', target: { type: 'SETTINGS' } },
      destination: { type: 'COLUMN', columnId: 'column', index: 1 },
    },
  ]);

  const commands = planOpenPane(
    workspace,
    { type: 'HELP' },
    { type: 'SHOW_BELOW', ratio: '1/3' },
    { sourcePaneId: 'upper', canOpenNewColumn: true },
  );
  assert.ok(commands);
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, commands);

  assert.equal(workspace.columns[0]!.tiles.length, 2);
  assert.equal(workspace.panes['old-lower'], undefined);
  assert.deepEqual(workspace.columns[0]!.tiles.map((tile) => tile.weight), [2, 1]);
  assert.equal(workspace.panes[workspace.columns[0]!.tiles[1]!.paneId]!.target.type, 'HELP');
});

test('show-below toggle closes only the matching pane directly below the source', () => {
  let workspace = openPane(emptyPaneWorkspace(), 'first', 'first-column');
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, [
    {
      type: 'OPEN_PANE',
      pane: { id: 'first-help', target: { type: 'HELP' } },
      destination: { type: 'COLUMN', columnId: 'first-column' },
    },
    {
      type: 'OPEN_PANE',
      pane: { id: 'later-help', target: { type: 'HELP' } },
      destination: { type: 'COLUMN', columnId: 'first-column' },
    },
  ]);
  workspace = openPane(workspace, 'second', 'second-column');
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, [
    {
      type: 'OPEN_PANE',
      pane: { id: 'second-help', target: { type: 'HELP' } },
      destination: { type: 'COLUMN', columnId: 'second-column' },
    },
  ]);

  const commands = planTogglePane(
    workspace,
    { type: 'HELP' },
    { type: 'SHOW_BELOW', ratio: '1/2' },
    { sourcePaneId: 'first', canOpenNewColumn: true },
  );
  assert.ok(commands);
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, commands);

  assert.equal(workspace.panes['first-help'], undefined);
  assert.notEqual(workspace.panes['later-help'], undefined);
  assert.notEqual(workspace.panes['second-help'], undefined);
});

test('pane drop planning reorders a complete column', () => {
  let workspace = openPane(emptyPaneWorkspace(), 'first', 'first-column');
  workspace = openPane(workspace, 'second', 'second-column');
  workspace = openPane(workspace, 'third', 'third-column');

  const commands = planPaneDropCommands(
    workspace,
    { paneId: 'first', columnId: 'first-column', kind: 'column' },
    { kind: 'column-gap', index: 3 },
    3,
  );
  assert.ok(commands);
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, commands);

  assert.deepEqual(
    workspace.columns.map((column) => column.id),
    ['second-column', 'third-column', 'first-column'],
  );
  assert.equal(workspace.focusedPaneId, 'first');
});

test('dropping a column below a pane moves all of its tiles', () => {
  let workspace = openPane(emptyPaneWorkspace(), 'source-upper', 'source-column');
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, [
    {
      type: 'OPEN_PANE',
      pane: { id: 'source-lower', target: { type: 'HELP' } },
      destination: { type: 'COLUMN', columnId: 'source-column' },
    },
    { type: 'SET_TILE_WEIGHT', paneId: 'source-upper', weight: 2 },
    { type: 'SET_TILE_WEIGHT', paneId: 'source-lower', weight: 3 },
  ]);
  workspace = openPane(workspace, 'target-upper', 'target-column');

  const commands = planPaneDropCommands(
    workspace,
    {
      paneId: 'source-upper',
      columnId: 'source-column',
      kind: 'column',
    },
    { kind: 'tile-gap', columnId: 'target-column', index: 1 },
    2,
  );
  assert.ok(commands);
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, commands);

  assert.deepEqual(workspace.columns[0]?.tiles, [
    { paneId: 'target-upper', weight: 1, collapsed: false },
    { paneId: 'source-upper', weight: 2, collapsed: false },
    { paneId: 'source-lower', weight: 3, collapsed: false },
  ]);
  assert.equal(workspace.focusedPaneId, 'source-upper');
});

test('moving a tile to another column preserves its split with the preceding tile', () => {
  let workspace = openPane(emptyPaneWorkspace(), 'source-upper', 'source-column');
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, [
    {
      type: 'OPEN_PANE',
      pane: { id: 'source-middle', target: { type: 'SETTINGS' } },
      destination: { type: 'COLUMN', columnId: 'source-column' },
    },
    {
      type: 'OPEN_PANE',
      pane: { id: 'source-lower', target: { type: 'HELP' } },
      destination: { type: 'COLUMN', columnId: 'source-column' },
    },
    { type: 'SET_TILE_WEIGHT', paneId: 'source-upper', weight: 2.5 },
    { type: 'SET_TILE_WEIGHT', paneId: 'source-middle', weight: 4 },
    { type: 'SET_TILE_WEIGHT', paneId: 'source-lower', weight: 7 },
  ]);
  workspace = openPane(workspace, 'target-upper', 'target-column');

  const commands = planPaneDropCommands(
    workspace,
    { paneId: 'source-lower', columnId: 'source-column', kind: 'tile' },
    { kind: 'tile-gap', columnId: 'target-column', index: 1 },
    2,
  );
  assert.ok(commands);
  workspace = applyPaneWorkspaceCommandsOrThrow(workspace, commands);

  assert.deepEqual(workspace.columns[1]?.tiles, [
    { paneId: 'target-upper', weight: 4, collapsed: false },
    { paneId: 'source-lower', weight: 7, collapsed: false },
  ]);
});
