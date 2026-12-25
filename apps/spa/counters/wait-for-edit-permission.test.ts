import assert from 'node:assert/strict';
import test from 'node:test';
import { atom, createStore } from 'jotai';
import type { ComposeCountersState } from './types';
import { waitForEditPermission } from './wait-for-edit-permission';

const ready = (scopeId: string, canEdit: boolean | null): ComposeCountersState => ({
  type: 'Ready',
  scopeId,
  entries: [],
  canEdit,
  isRefreshing: false,
  lastRefreshFailed: false,
});

test('sending waits until the edit permission of the character is known', async () => {
  const store = createStore();
  const stateAtom = atom<ComposeCountersState>({ type: 'Loading' });
  const waiting = waitForEditPermission(store, stateAtom, 'scope', 1000);
  store.set(stateAtom, ready('other', true));
  store.set(stateAtom, ready('scope', null));
  store.set(stateAtom, ready('scope', false));
  assert.equal(await waiting, false);
  assert.equal(await waitForEditPermission(store, stateAtom, 'scope', 1000), false);
});

test('sending does not wait forever for the edit permission', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = createStore();
  const stateAtom = atom<ComposeCountersState>({ type: 'Loading' });
  const waiting = waitForEditPermission(store, stateAtom, 'scope', 1000);
  t.mock.timers.tick(1000);
  assert.equal(await waiting, null);
});
