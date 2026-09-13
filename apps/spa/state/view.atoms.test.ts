import assert from 'node:assert/strict';
import test from 'node:test';
import { createStore } from 'jotai';
import {
  focusedPaneColumnIdAtom,
  paneColumnsAtom,
  paneInstancesAtom,
  paneWorkspaceAtom,
  paneWorkspaceCommandsAtom,
  routeAtom,
  switchSpaceAtom,
} from './view.atoms';

const initializeWorkspace = (store: ReturnType<typeof createStore>) => {
  store.set(paneWorkspaceCommandsAtom, [
    {
      type: 'OPEN_PANE',
      pane: { id: 'pane-0', target: { type: 'SETTINGS' } },
      destination: { type: 'NEW_COLUMN', columnId: 'column-0' },
    },
    {
      type: 'OPEN_PANE',
      pane: { id: 'pane-1', target: { type: 'HELP' } },
      destination: { type: 'COLUMN', columnId: 'column-0', weight: 2 },
    },
    { type: 'FOCUS_PANE', paneId: 'pane-0' },
  ]);
};

test('focusing a pane does not rebuild columns or pane instances', () => {
  const store = createStore();
  initializeWorkspace(store);
  const columns = store.get(paneColumnsAtom);
  const panes = store.get(paneInstancesAtom);

  store.set(paneWorkspaceCommandsAtom, [{ type: 'FOCUS_PANE', paneId: 'pane-1' }]);
  assert.equal(store.get(paneWorkspaceAtom).focusedPaneId, 'pane-1');
  assert.equal(store.get(focusedPaneColumnIdAtom), 'column-0');
  assert.equal(store.get(paneColumnsAtom), columns);
  assert.equal(store.get(paneInstancesAtom), panes);
});

test('switching space changes the route and clears the workspace together', () => {
  const store = createStore();
  initializeWorkspace(store);

  const spaceId = '11111111-1111-4111-8111-111111111111';
  store.set(switchSpaceAtom, spaceId);

  assert.deepEqual(store.get(routeAtom), { type: 'SPACE', spaceId });
  assert.deepEqual(store.get(paneInstancesAtom), {});
  assert.deepEqual(store.get(paneWorkspaceAtom).columns, []);
});
