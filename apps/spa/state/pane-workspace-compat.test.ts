import assert from 'node:assert/strict';
import test from 'node:test';
import { paneWorkspaceFromLayout } from './pane-layout';
import {
  adaptPaneLayoutForPaneList,
  createPaneWorkspaceCompatibility,
  panesFromWorkspaceCompatibility,
  updatePaneWorkspaceCompatibility,
  updatePaneWorkspaceFromPanes,
} from './pane-workspace-compat';
import type { PaneLayout } from './pane-layout.types';

test('pane-list adaptation keeps all targets by splitting columns and promoting transient panes', () => {
  const layout: PaneLayout = {
    columns: [
      {
        width: 2,
        collapsed: true,
        tiles: [
          { target: { type: 'SETTINGS' }, weight: 1, collapsed: false },
          { target: { type: 'HELP' }, weight: 2, collapsed: true },
          { target: { type: 'WELCOME' }, weight: 3, collapsed: false },
        ],
      },
    ],
    transient: [{ target: { type: 'LOGIN' }, anchorIndex: 0 }],
  };

  assert.deepEqual(adaptPaneLayoutForPaneList(layout), {
    columns: [
      {
        width: 2,
        collapsed: true,
        tiles: layout.columns[0]!.tiles.slice(0, 2),
      },
      {
        width: 1,
        collapsed: false,
        tiles: layout.columns[0]!.tiles.slice(2),
      },
      {
        width: 1,
        collapsed: false,
        tiles: [{ target: { type: 'LOGIN' }, weight: 1, collapsed: false }],
      },
    ],
    transient: [],
  });
});

test('compatibility writes preserve identities, order and focus', () => {
  const layout: PaneLayout = {
    columns: [
      {
        width: 1,
        collapsed: false,
        tiles: [
          { target: { type: 'SETTINGS' }, weight: 1, collapsed: false },
          { target: { type: 'HELP' }, weight: 2, collapsed: true },
        ],
      },
      {
        width: 1,
        collapsed: false,
        tiles: [{ target: { type: 'LOGIN' }, weight: 1, collapsed: false }],
      },
    ],
    transient: [],
  };
  const workspace = paneWorkspaceFromLayout(layout, {
    paneId: (index) => `pane-${index}`,
    columnId: (index) => `column-${index}`,
  }).unwrap();
  workspace.focusedPaneId = 'pane-1';
  const state = createPaneWorkspaceCompatibility(workspace);
  const panes = panesFromWorkspaceCompatibility(state);

  assert.deepEqual(panes, [
    {
      type: 'SETTINGS',
      key: 0,
      child: { pane: { type: 'HELP' }, ratio: '2/3' },
    },
    { type: 'LOGIN', key: 1 },
  ]);

  const moved = updatePaneWorkspaceFromPanes(state, [
    {
      ...panes[1]!,
      child: { pane: panes[0]!.child!.pane, ratio: '1/2' },
    },
    { type: 'SETTINGS', key: 0 },
  ]);
  assert.deepEqual(
    moved.workspace.columns.map((column) => column.id),
    ['column-1', 'column-0'],
  );
  assert.deepEqual(
    moved.workspace.columns.map((column) => column.tiles.map((tile) => tile.paneId)),
    [['pane-2', 'pane-1'], ['pane-0']],
  );
  assert.deepEqual(Object.keys(moved.workspace.panes).sort(), ['pane-0', 'pane-1', 'pane-2']);
  assert.equal(moved.workspace.columns[0]!.tiles[1]!.collapsed, true);
  assert.equal(moved.workspace.focusedPaneId, 'pane-1');
});

test('workspace updates preserve existing numeric column keys', () => {
  const workspace = paneWorkspaceFromLayout({
    columns: [
      {
        width: 1,
        collapsed: false,
        tiles: [{ target: { type: 'SETTINGS' }, weight: 1, collapsed: false }],
      },
    ],
    transient: [],
  }).unwrap();
  const state = createPaneWorkspaceCompatibility(workspace);
  const existingColumn = workspace.columns[0]!;
  const next = updatePaneWorkspaceCompatibility(state, {
    panes: {
      ...workspace.panes,
      'new-pane': { id: 'new-pane', target: { type: 'HELP' } },
    },
    columns: [
      {
        id: 'new-column',
        width: 1,
        collapsed: false,
        tiles: [{ paneId: 'new-pane', weight: 1, collapsed: false }],
      },
      existingColumn,
    ],
    transient: [],
    focusedPaneId: 'new-pane',
  });

  assert.equal(next.columnKeys.get(existingColumn.id), 0);
  assert.equal(next.columnKeys.get('new-column'), 1);
});
