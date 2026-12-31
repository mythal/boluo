import type { ApiErrorCode, RequestLimits } from '@boluo/api';
import { MAX_UPDATE_BYTES } from '@boluo/document-sync';
import { Err, Ok } from '@boluo/utils/result';
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { decodeBase64, encodeBase64 } from './base64';
import { type DocumentApi, documentTransport, ownTransport, STALLED_AFTER_MS } from './transport';

const REF = { spaceId: 'space', documentId: 'document' };
const BYTES = new Uint8Array([0, 1, 254, 255]);
const UPDATE = {
  seq: 2,
  submissionId: 'submission',
  authorId: 'someone',
  format: 1,
  created: '2026-01-01T00:00:00Z',
  payload: encodeBase64(BYTES),
};
const REQUEST = {
  submissionId: 'submission',
  precondition: { type: 'Merge' as const },
  knownSeq: 1,
  format: 1,
  payload: BYTES,
};

const respond = (respondTo: (path: string, body?: unknown) => Promise<unknown>) => {
  const api = {
    get: (path: string) => respondTo(path),
    post: (path: string, _query: null, body: unknown) => respondTo(path, body),
  } as unknown as DocumentApi;
  return documentTransport(REF, api);
};

const failWith = (code: ApiErrorCode) =>
  respond(() => Promise.resolve(new Err({ code, message: '' })));

describe('documentTransport', () => {
  test('converts binary content in both directions', async () => {
    const bodies: unknown[] = [];
    const transport = respond((path, body) => {
      if (path === '/documents/open') {
        const snapshot = { seq: 1, format: 1, state: encodeBase64(BYTES) };
        return Promise.resolve(new Ok({ snapshot, updates: [UPDATE], headSeq: 2, layoutSeq: 1 }));
      }
      bodies.push(body);
      const continuation = { type: 'Updates', updates: [UPDATE], headSeq: 2 };
      return Promise.resolve(new Ok({ type: 'Accepted', seq: 2, continuation }));
    });
    const opened = await transport.open();
    assert.ok(opened.kind === 'ok');
    assert.deepEqual(opened.value.snapshot?.state, BYTES);
    assert.equal(opened.value.layoutSeq, 1);
    assert.deepEqual(opened.value.updates[0]?.payload, BYTES);

    const appended = await transport.append(REQUEST);
    assert.deepEqual(bodies, [{ ...REF, ...REQUEST, payload: encodeBase64(BYTES) }]);
    assert.ok(appended.kind === 'ok' && appended.value.type === 'Accepted');
    assert.ok(appended.value.continuation.type === 'Updates');
    assert.deepEqual(appended.value.continuation.updates[0]?.payload, BYTES);
  });

  test('maps Stale append responses with decoded continuation updates', async () => {
    const transport = respond(() =>
      Promise.resolve(
        new Ok({ type: 'Stale', continuation: { type: 'Updates', updates: [UPDATE], headSeq: 2 } }),
      ),
    );
    const result = await transport.append({
      ...REQUEST,
      precondition: { type: 'AtSeq', baseSeq: 1 },
    });
    assert.ok(result.kind === 'ok' && result.value.type === 'Stale');
    assert.ok(result.value.continuation.type === 'Updates');
    assert.deepEqual(result.value.continuation.updates[0]?.payload, BYTES);
  });

  test('refuses a payload above the hard limit before base64 encoding or upload', async () => {
    const transport = respond(() => assert.fail('must not upload'));
    const payload = new Uint8Array(MAX_UPDATE_BYTES + 1);
    assert.deepEqual(await transport.append({ ...REQUEST, payload }), {
      kind: 'ok',
      value: { type: 'Rejected', reason: 'too-large' },
    });
  });

  test('tells final refusals from failures that may pass', async () => {
    const archived = failWith('CONFLICT');
    assert.deepEqual(await archived.append(REQUEST), { kind: 'refused', reason: 'archived' });
    assert.deepEqual(await archived.updates(1), { kind: 'unknown' });

    const forbidden = { kind: 'refused', reason: 'no-permission' };
    assert.deepEqual(await failWith('NO_PERMISSION').append(REQUEST), forbidden);
    assert.deepEqual(await failWith('UNAUTHENTICATED').open(), forbidden);
    assert.deepEqual(await failWith('NOT_FOUND').open(), { kind: 'refused', reason: 'not-found' });

    const tooLarge = { kind: 'ok', value: { type: 'Rejected', reason: 'too-large' } };
    assert.deepEqual(await failWith('PAYLOAD_TOO_LARGE').append(REQUEST), tooLarge);
    const invalid = { kind: 'ok', value: { type: 'Rejected', reason: 'invalid' } };
    assert.deepEqual(await failWith('BAD_REQUEST').append(REQUEST), invalid);

    for (const code of ['FETCH_FAIL', 'NOT_JSON', 'UNEXPECTED', 'LIMIT_EXCEEDED'] as const) {
      assert.deepEqual(await failWith(code).append(REQUEST), { kind: 'unknown' });
    }
  });

  test('gives a large payload more time to be sent', async () => {
    const limits: (number | undefined)[] = [];
    const post = (_path: string, _query: null, _body: unknown, options: RequestLimits) => {
      limits.push(options.stalledAfterMs);
      return Promise.resolve(new Err({ code: 'FETCH_FAIL', cause: null }));
    };
    const transport = documentTransport(REF, { post } as unknown as DocumentApi);
    await transport.append(REQUEST);
    await transport.append({ ...REQUEST, payload: new Uint8Array(MAX_UPDATE_BYTES) });
    const [small, large] = limits;
    assert.ok(small! < 1.01 * STALLED_AFTER_MS);
    assert.ok(large! > STALLED_AFTER_MS + MAX_UPDATE_BYTES / 32);
  });

  test('forwards AbortSignal to requests', async () => {
    const signals: (AbortSignal | undefined)[] = [];
    const get = (_path: string, _query: unknown, options: RequestLimits) => {
      signals.push(options.signal);
      return Promise.resolve(new Err({ code: 'FETCH_FAIL', cause: null }));
    };
    const post = (_path: string, _query: null, _body: unknown, options: RequestLimits) => {
      signals.push(options.signal);
      return Promise.resolve(new Err({ code: 'FETCH_FAIL', cause: null }));
    };
    const transport = ownTransport(
      documentTransport(REF, { get, post } as unknown as DocumentApi),
      () => true,
    );
    const controller = new AbortController();
    await transport.open(controller.signal);
    await transport.updates(0, controller.signal);
    await transport.append(REQUEST, controller.signal);
    assert.deepEqual(signals, [controller.signal, controller.signal, controller.signal]);
  });
});

test('ownTransport sends nothing while someone else is logged in', async () => {
  let requests = 0;
  let isCurrentUser = true;
  const transport = ownTransport(
    respond(() => {
      requests += 1;
      return Promise.resolve(new Ok({ snapshot: null, updates: [], headSeq: 0 }));
    }),
    () => isCurrentUser,
  );
  await transport.open();
  isCurrentUser = false;
  assert.deepEqual(await transport.append(REQUEST), { kind: 'refused', reason: 'no-permission' });
  assert.equal(requests, 1);
});

test('base64 survives content longer than one call can take as arguments', () => {
  const bytes = Uint8Array.from({ length: 300_000 }, (_, index) => index % 256);
  assert.deepEqual(decodeBase64(encodeBase64(bytes)), bytes);
  assert.equal(encodeBase64(BYTES), Buffer.from(BYTES).toString('base64'));
});
