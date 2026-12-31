import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import test, { describe, type TestContext } from 'node:test';
import { appFetch } from './common';

const serve = async (t: TestContext, listener: RequestListener): Promise<string> => {
  const server = createServer(listener).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

const BODY = Buffer.from(JSON.stringify({ isOk: true, ok: '渡口' }));

describe('appFetch with a limit on stalling', () => {
  test('waits for a download that is slow but goes on', async (t) => {
    const url = await serve(t, (_request, response) => {
      response.setHeader('content-type', 'application/json');
      let sent = 0;
      const timer = setInterval(() => {
        response.write(BODY.subarray(sent, sent + 1));
        sent += 1;
        if (sent < BODY.length) return;
        clearInterval(timer);
        response.end();
      }, 20);
    });
    const result = await appFetch<string>(url, {}, { stalledAfterMs: 300 });
    assert.equal(result.isOk && result.some, '渡口');
  });

  test('cancels a request without a response and one that stops halfway', async (t) => {
    for (const beginning of [null, BODY.subarray(0, 5)]) {
      let isClosed = false;
      const url = await serve(t, (_request, response) => {
        response.on('close', () => (isClosed = true));
        if (beginning) response.write(beginning);
      });
      const result = await appFetch(url, {}, { stalledAfterMs: 50 });
      assert.equal(result.isErr && result.err.code, 'FETCH_FAIL');
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.ok(isClosed);
    }
  });

  test('stops when the caller does', async (t) => {
    const url = await serve(t, () => {});
    const abort = new AbortController();
    const result = appFetch(url, {}, { signal: abort.signal, stalledAfterMs: 60_000 });
    abort.abort();
    assert.ok((await result).isErr);
  });
});
