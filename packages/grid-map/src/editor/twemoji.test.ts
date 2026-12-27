import assert from 'node:assert/strict';
import test from 'node:test';
import { TwemojiCache, twemojiName } from './twemoji';

test('twemoji names', () => {
  assert.equal(twemojiName('🚪'), '1f6aa');
  assert.equal(twemojiName('⛰️'), '26f0');
  assert.equal(twemojiName('🧑‍🚒'), '1f9d1-200d-1f692');
  assert.equal(twemojiName('🏳️‍🌈'), '1f3f3-fe0f-200d-1f308');
});

test('emoji that settle close together notify once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', () => Promise.resolve(new Response(null, { status: 404 })));
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const cache = new TwemojiCache('https://example.com/');
  let notified = 0;
  cache.subscribe(() => notified++);
  cache.get('🌲');
  await flush();
  t.mock.timers.tick(50);
  cache.get('🏰');
  await flush();
  assert.equal(notified, 0);
  t.mock.timers.tick(50);
  assert.equal(notified, 1);
  assert.equal(cache.getVersion(), 1);

  cache.get('⛺');
  await flush();
  t.mock.timers.tick(100);
  assert.equal(notified, 2);
});

test('waiting for the emoji does not wait for the notification', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', () => Promise.resolve(new Response(null, { status: 404 })));
  const cache = new TwemojiCache('https://example.com/');
  let notified = 0;
  cache.subscribe(() => notified++);
  cache.get('🌲');
  assert.equal(await cache.settlesWithin(5000), true);
  assert.equal(notified, 0);
});

test('waiting for the emoji gives up after the timeout', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', () => new Promise(() => {}));
  const cache = new TwemojiCache('https://example.com/');
  cache.get('🌲');
  const isSettled = cache.settlesWithin(500);
  t.mock.timers.tick(500);
  assert.equal(await isSettled, false);
});
