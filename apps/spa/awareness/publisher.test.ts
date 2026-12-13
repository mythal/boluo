import assert from 'node:assert/strict';
import test, { beforeEach, mock } from 'node:test';
import {
  AWARENESS_LINGER_MS,
  AWARENESS_REFRESH_MS,
  AWARENESS_THROTTLE_MS,
  AwarenessPublisher,
  type AwarenessState,
} from './publisher';

beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
});

const setup = () => {
  const sent: (AwarenessState | null)[] = [];
  const publisher = new AwarenessPublisher((state) => sent.push(state));
  return { publisher, sent };
};

test('sends at most once per throttle window, keeping the latest state', () => {
  const { publisher, sent } = setup();
  publisher.set({ x: 1 });
  publisher.set({ x: 2 });
  publisher.set({ x: 3 });
  assert.deepEqual(sent, [{ x: 1 }]);
  mock.timers.tick(AWARENESS_THROTTLE_MS);
  assert.deepEqual(sent, [{ x: 1 }, { x: 3 }]);
});

test('a change that returns to the sent state within the window sends nothing', () => {
  const { publisher, sent } = setup();
  publisher.set({ x: 1 });
  publisher.set({ x: 2 });
  publisher.set({ x: 1 });
  mock.timers.tick(AWARENESS_THROTTLE_MS);
  assert.deepEqual(sent, [{ x: 1 }]);
});

test('refreshes a held state', () => {
  const { publisher, sent } = setup();
  publisher.set({ x: 1 });
  mock.timers.tick(AWARENESS_REFRESH_MS);
  assert.deepEqual(sent, [{ x: 1 }, { x: 1 }]);
});

test('lingers before clearing, unless a new state arrives', () => {
  const { publisher, sent } = setup();
  publisher.set({ x: 1 });
  publisher.set(null);
  mock.timers.tick(AWARENESS_LINGER_MS - 1);
  publisher.set({ x: 2 });
  mock.timers.tick(AWARENESS_LINGER_MS);
  assert.deepEqual(sent, [{ x: 1 }, { x: 2 }]);

  publisher.set(null);
  mock.timers.tick(AWARENESS_LINGER_MS);
  assert.deepEqual(sent, [{ x: 1 }, { x: 2 }, null]);
  mock.timers.tick(AWARENESS_REFRESH_MS);
  assert.equal(sent.length, 3);
});

test('clearing now bypasses the throttle and sends nothing if nothing was sent', () => {
  const { publisher, sent } = setup();
  publisher.clearNow();
  assert.deepEqual(sent, []);
  publisher.set({ x: 1 });
  publisher.clearNow();
  assert.deepEqual(sent, [{ x: 1 }, null]);
});

test('resends the held state after reconnecting', () => {
  const { publisher, sent } = setup();
  publisher.reconnected();
  assert.deepEqual(sent, []);
  publisher.set({ x: 1 });
  publisher.reconnected();
  assert.deepEqual(sent, [{ x: 1 }, { x: 1 }]);
});

test('immediate updates bypass the throttle so completed frames are not overwritten', () => {
  const { publisher, sent } = setup();
  publisher.set({ id: 1, pt: [0, 0] });
  publisher.set({ id: 1, pt: [0, 0], done: true }, true);
  publisher.set({ id: 2, pt: [10, 10] });
  publisher.set({ id: 2, pt: [10, 10], done: true }, true);
  assert.deepEqual(sent, [
    { id: 1, pt: [0, 0] },
    { id: 1, pt: [0, 0], done: true },
    { id: 2, pt: [10, 10], done: true },
  ]);
});

test('immediate flushes a pending throttled state even when its value did not change', () => {
  const { publisher, sent } = setup();
  publisher.set({ id: 1, pt: [0, 0] });
  publisher.set({ id: 1, pt: [0, 0, 5, 5] });
  assert.deepEqual(sent, [{ id: 1, pt: [0, 0] }]);

  publisher.set({ id: 1, pt: [0, 0, 5, 5] }, true);
  assert.deepEqual(sent, [
    { id: 1, pt: [0, 0] },
    { id: 1, pt: [0, 0, 5, 5] },
  ]);

  // Already sent: calling immediate again does not duplicate.
  publisher.set({ id: 1, pt: [0, 0, 5, 5] }, true);
  assert.equal(sent.length, 2);
});
