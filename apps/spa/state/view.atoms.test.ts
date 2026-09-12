import assert from 'node:assert/strict';
import test from 'node:test';
import { createStore } from 'jotai';
import {
  focusPaneAtom,
  panesAtom,
  paneWorkspaceAtom,
  routeAtom,
  switchSpaceAtom,
} from './view.atoms';

test('compatibility pane writes update the workspace while preserving identities and focus', () => {
  const store = createStore();
  store.set(panesAtom, [
    {
      type: 'SETTINGS',
      key: 4,
      child: { pane: { type: 'HELP' }, ratio: '2/3' },
    },
  ]);

  const initial = store.get(paneWorkspaceAtom);
  const column = initial.columns[0]!;
  const parentId = column.tiles[0]!.paneId;
  const childId = column.tiles[1]!.paneId;
  assert.equal(initial.panes[parentId]!.target.type, 'SETTINGS');
  assert.equal(initial.panes[childId]!.target.type, 'HELP');
  assert.equal(initial.focusedPaneId, parentId);
  const paneList = store.get(panesAtom);

  store.set(focusPaneAtom, { key: 4, isChild: true });
  assert.equal(store.get(paneWorkspaceAtom).focusedPaneId, childId);
  assert.equal(store.get(panesAtom), paneList);

  store.set(panesAtom, (panes) => [{ ...panes[0]!, child: { ...panes[0]!.child!, ratio: '1/3' } }]);
  const updated = store.get(paneWorkspaceAtom);
  assert.equal(updated.columns[0]!.id, column.id);
  assert.equal(updated.columns[0]!.tiles[0]!.paneId, parentId);
  assert.equal(updated.columns[0]!.tiles[1]!.paneId, childId);
  assert.equal(updated.focusedPaneId, childId);
  assert.deepEqual(
    updated.columns[0]!.tiles.map((tile) => tile.weight),
    [2, 1],
  );
});

test('switching space changes the route and clears the workspace together', () => {
  const store = createStore();
  store.set(panesAtom, [{ type: 'HELP', key: 0 }]);

  const spaceId = '11111111-1111-4111-8111-111111111111';
  store.set(switchSpaceAtom, spaceId);

  assert.deepEqual(store.get(routeAtom), { type: 'SPACE', spaceId });
  assert.deepEqual(store.get(panesAtom), []);
  assert.deepEqual(store.get(paneWorkspaceAtom).columns, []);
});
