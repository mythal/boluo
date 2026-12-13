import { createStore } from 'jotai';
import assert from 'node:assert/strict';
import test, { beforeEach, mock } from 'node:test';
import {
  AWARENESS_TTL_MS,
  awarenessTargetAtomFamily,
  clearAwarenessAtom,
  receiveAwarenessAtom,
} from './store';

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
});

const set = (connectionId: string, state: { x: number } | null, target = 'map', key = 'k') =>
  ({
    type: 'AWARENESS',
    sender: `user-${connectionId}`,
    connectionId,
    target,
    key,
    state,
  }) as const;

test('a state is replaced, refreshed by heartbeats, cleared, and expires', () => {
  const store = createStore();
  store.set(receiveAwarenessAtom, set('a', { x: 1 }));
  store.set(receiveAwarenessAtom, set('a', { x: 2 }));
  assert.deepEqual(
    store.get(awarenessTargetAtomFamily('map')).map(({ state }) => state),
    [{ x: 2 }],
  );
  store.set(receiveAwarenessAtom, set('a', null));
  assert.equal(store.get(awarenessTargetAtomFamily('map')).length, 0);

  store.set(receiveAwarenessAtom, set('b', { x: 3 }));
  const initialSnapshot = store.get(awarenessTargetAtomFamily('map'));
  mock.timers.tick(10_000);
  // Identical heartbeat extends TTL without churning the target atom snapshot.
  store.set(receiveAwarenessAtom, set('b', { x: 3 }));
  assert.equal(store.get(awarenessTargetAtomFamily('map')), initialSnapshot);

  mock.timers.tick(AWARENESS_TTL_MS - 1);
  assert.equal(store.get(awarenessTargetAtomFamily('map')).length, 1);
  mock.timers.tick(AWARENESS_TTL_MS);
  assert.equal(store.get(awarenessTargetAtomFamily('map')).length, 0);
});

test('a gone connection loses its states on every target', () => {
  const store = createStore();
  store.set(receiveAwarenessAtom, set('a', { x: 1 }, 'map'));
  store.set(receiveAwarenessAtom, set('a', { x: 1 }, 'channel'));
  store.set(receiveAwarenessAtom, set('b', { x: 1 }, 'map'));
  store.set(receiveAwarenessAtom, { type: 'AWARENESS_GONE', connectionId: 'a' });
  assert.deepEqual(
    store.get(awarenessTargetAtomFamily('map')).map(({ connectionId }) => connectionId),
    ['b'],
  );
  assert.equal(store.get(awarenessTargetAtomFamily('channel')).length, 0);
});

test('only changes to a target replace its snapshot and notify its listeners', () => {
  const store = createStore();
  let notified = 0;
  store.sub(awarenessTargetAtomFamily('map'), () => notified++);
  store.set(receiveAwarenessAtom, set('a', { x: 1 }, 'map'));
  const before = store.get(awarenessTargetAtomFamily('map'));
  store.set(receiveAwarenessAtom, set('a', { x: 1 }, 'other'));
  assert.equal(store.get(awarenessTargetAtomFamily('map')), before);
  assert.equal(notified, 1);
  store.set(clearAwarenessAtom);
  assert.notEqual(store.get(awarenessTargetAtomFamily('map')), before);
  assert.equal(notified, 2);
});
