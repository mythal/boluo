import assert from 'node:assert/strict';
import test, { afterEach, beforeEach, describe, mock } from 'node:test';
import { type Deferred, defer, settle } from '../test-helpers/promises';
import { EFFECT_TIMEOUT_MS, startChatEffectWorker } from './chat-effect-worker';
import { mergeEffects } from './chat.effects';
import type { ChatEffect } from './chat.types';

const documentsChanged = (id: string, spaceId = 'space'): ChatEffect => ({
  type: 'DOCUMENT_CHANGED',
  id,
  spaceId,
  dedupeKey: `documents:${spaceId}`,
});

const setUp = () => {
  let queue: ChatEffect[] = [];
  const listeners = new Set<() => void>();
  const change = (next: ChatEffect[]) => {
    queue = next;
    listeners.forEach((listener) => listener());
  };
  const applied: ({ id: string } & Deferred<void>)[] = [];
  const failed: string[] = [];
  const busyLanes = new Set<string>();
  const start = () =>
    startChatEffectWorker({
      readQueue: () => queue,
      subscribeQueue: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      apply: ({ id }) => {
        const result = defer<void>();
        applied.push({ id, ...result });
        return result.promise;
      },
      onHandled: (id) => change(queue.filter((effect) => effect.id !== id)),
      onError: (_error, { id }) => failed.push(id),
      busyLanes,
    });
  return {
    start,
    applied,
    failed,
    add: (...effects: ChatEffect[]) => change(mergeEffects(queue, effects)),
    ids: () => applied.map(({ id }) => id),
    queued: () => queue.map(({ id }) => id),
  };
};

describe('startChatEffectWorker', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
  afterEach(() => mock.timers.reset());

  test('applies each effect once, without waiting for unrelated ones', async () => {
    const { start, add, applied, ids, queued } = setUp();
    add(documentsChanged('a', '1'));
    start();
    await settle();
    add(documentsChanged('b', '2'));
    await settle();
    assert.deepEqual(ids(), ['a', 'b']);
    applied[1]!.resolve();
    await settle();
    assert.deepEqual(queued(), ['a']);
    applied[0]!.resolve();
    await settle();
    assert.deepEqual(queued(), []);
    assert.deepEqual(ids(), ['a', 'b']);
  });

  test('runs only the last of the effects that replaced the one in flight', async () => {
    const { start, add, applied, ids, queued } = setUp();
    start();
    for (const id of ['a', 'b', 'c', 'd']) {
      add(documentsChanged(id));
      await settle();
    }
    applied[0]!.resolve();
    await settle();
    assert.deepEqual(ids(), ['a', 'd']);
    applied[1]!.resolve();
    await settle();
    assert.deepEqual(queued(), []);
  });

  test('goes on after an effect that fails or never settles', async () => {
    const { start, add, applied, failed, ids } = setUp();
    start();
    for (const id of ['a', 'b', 'c']) {
      add(documentsChanged(id));
      await settle();
      if (id === 'a') applied[0]!.reject(new Error('failed'));
      await settle();
    }
    assert.deepEqual(ids(), ['a', 'b']);
    mock.timers.tick(EFFECT_TIMEOUT_MS);
    await settle();
    assert.deepEqual(ids(), ['a', 'b', 'c']);
    assert.deepEqual(failed, ['a', 'b']);
  });

  test('applies an effect once when React starts, stops, and starts again', async () => {
    const { start, add, ids } = setUp();
    add(documentsChanged('a'));
    start()();
    start();
    await settle();
    assert.deepEqual(ids(), ['a']);
  });

  test('does not re-run an in-flight effect when restarted, and applies its replacement after it settles', async () => {
    const { start, add, applied, ids, queued } = setUp();
    const stop = start();
    add(documentsChanged('a'));
    await settle();
    assert.deepEqual(ids(), ['a']);
    add(documentsChanged('b'));
    stop();
    start();
    await settle();
    assert.deepEqual(ids(), ['a']);
    applied[0]!.resolve();
    await settle();
    assert.deepEqual(ids(), ['a', 'b']);
    applied[1]!.resolve();
    await settle();
    assert.deepEqual(queued(), []);
  });

  test('begins nothing more after it was stopped', async () => {
    const { start, add, applied, ids, queued } = setUp();
    const stop = start();
    add(documentsChanged('a'));
    await settle();
    add(documentsChanged('b'));
    stop();
    applied[0]!.resolve();
    await settle();
    assert.deepEqual(ids(), ['a']);
    assert.deepEqual(queued(), ['b']);
  });
});
