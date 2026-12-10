import assert from 'node:assert/strict';
import test, { beforeEach, mock } from 'node:test';
import { AWARENESS_TTL_MS, AwarenessStore } from './store';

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

test('a state is replaced, cleared, and expires', () => {
  const store = new AwarenessStore();
  store.receive(set('a', { x: 1 }));
  store.receive(set('a', { x: 2 }));
  assert.deepEqual(
    store.snapshot('map').map(({ state }) => state),
    [{ x: 2 }],
  );
  store.receive(set('a', null));
  assert.equal(store.snapshot('map').length, 0);

  store.receive(set('b', { x: 3 }));
  mock.timers.tick(AWARENESS_TTL_MS - 1);
  assert.equal(store.snapshot('map').length, 1);
  mock.timers.tick(AWARENESS_TTL_MS);
  assert.equal(store.snapshot('map').length, 0);
});

test('a gone connection loses its states on every target', () => {
  const store = new AwarenessStore();
  store.receive(set('a', { x: 1 }, 'map'));
  store.receive(set('a', { x: 1 }, 'channel'));
  store.receive(set('b', { x: 1 }, 'map'));
  store.receive({ type: 'AWARENESS_GONE', connectionId: 'a' });
  assert.deepEqual(
    store.snapshot('map').map(({ connectionId }) => connectionId),
    ['b'],
  );
  assert.equal(store.snapshot('channel').length, 0);
});

test('only changes to a target replace its snapshot and notify its listeners', () => {
  const store = new AwarenessStore();
  let notified = 0;
  store.subscribe('map', () => notified++);
  store.receive(set('a', { x: 1 }, 'map'));
  const before = store.snapshot('map');
  store.receive(set('a', { x: 1 }, 'other'));
  assert.equal(store.snapshot('map'), before);
  assert.equal(notified, 1);
  store.clear();
  assert.notEqual(store.snapshot('map'), before);
  assert.equal(notified, 2);
});
