import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { backendUrlAtom } from '@boluo/api-browser';
import { store } from '@boluo/store';
import { type StateChangeLog, withStateChangeLog } from './state-change-log';

const log: StateChangeLog = {
  spaceId: 'space',
  channelId: 'channel',
  character: { id: 'character', name: 'Lin', color: '', scopeId: 'scope' },
  items: [
    {
      entryId: 'hp',
      key: 'hp',
      scopeId: 'scope',
      expectedVersion: 'v1',
      beforeValue: 10,
      afterValue: 9,
      min: null,
      max: null,
    },
  ],
};

globalThis.localStorage ??= { getItem: () => null } as unknown as Storage;

const recordRequests = (t: TestContext): string[] => {
  store.set(backendUrlAtom, 'http://boluo.test');
  const paths: string[] = [];
  t.mock.method(globalThis, 'fetch', (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    paths.push(new URL(url).pathname);
    return Promise.resolve(
      new Response(JSON.stringify({ isOk: true, ok: { id: 'log-message' } }), {
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
  return paths;
};

test('deletes the log message when the server rejects the write', async (t) => {
  const paths = recordRequests(t);
  const rejection = Object.assign(new Error('stale version'), { code: 'CONFLICT' });
  await assert.rejects(
    withStateChangeLog(log, () => Promise.reject(rejection)),
    (cause) => cause === rejection,
  );
  assert.deepEqual(paths, ['/api/messages/send', '/api/messages/delete']);
});

for (const code of ['FETCH_FAIL', 'NOT_JSON'] as const) {
  test(`keeps the log message when the write may have committed (${code})`, async (t) => {
    const paths = recordRequests(t);
    const failure = Object.assign(new Error('response lost'), { code });
    await assert.rejects(
      withStateChangeLog(log, () => Promise.reject(failure)),
      (cause) => cause === failure,
    );
    assert.deepEqual(paths, ['/api/messages/send']);
  });
}
