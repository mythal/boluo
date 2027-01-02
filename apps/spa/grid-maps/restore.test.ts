import type { ApiError } from '@boluo/api';
import { GridMapDocumentContent } from '@boluo/grid-map/content';
import { Err, Ok } from '@boluo/utils/result';
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import {
  canRestoreGridMapVersion,
  executeGridMapVersionRestore,
  RESTORE_FAILURES,
  truncateVersionName,
} from './restore';

const apiError = (code: ApiError['code']): ApiError => ({ code, message: code }) as ApiError;

const makeSession = (options: { flush?: boolean; catchUp?: boolean } = {}) => {
  const content = new GridMapDocumentContent(() => {});
  const caughtUp: number[] = [];
  return {
    content,
    caughtUp,
    flush: () => Promise.resolve(options.flush ?? true),
    catchUp: (seq: number) => {
      caughtUp.push(seq);
      return Promise.resolve(options.catchUp ?? true);
    },
  };
};

describe('canRestoreGridMapVersion', () => {
  test('requires saved status, CONNECTED realtime state, and unlocked content', () => {
    assert.equal(canRestoreGridMapVersion({ kind: 'saved' }, 'CONNECTED'), true);
    assert.equal(canRestoreGridMapVersion({ kind: 'saved' }, 'CONNECTED', false), true);
    assert.equal(canRestoreGridMapVersion({ kind: 'saved' }, 'CONNECTED', true), false);
    assert.equal(canRestoreGridMapVersion({ kind: 'saved' }, 'CLOSED'), false);
    assert.equal(canRestoreGridMapVersion({ kind: 'saved' }, 'CONNECTING'), false);
    assert.equal(canRestoreGridMapVersion({ kind: 'saved' }, 'ERROR'), false);
    assert.equal(canRestoreGridMapVersion({ kind: 'saving' }, 'CONNECTED'), false);
    assert.equal(canRestoreGridMapVersion({ kind: 'retrying' }, 'CONNECTED'), false);
    assert.equal(
      canRestoreGridMapVersion(
        { kind: 'stopped', reason: 'invalid', hasUnsavedEdits: true, recovery: 'reload' },
        'CONNECTED',
      ),
      false,
    );
  });
});

describe('RESTORE_FAILURES', () => {
  test('maps permanent failures to refused and transient failures to unknown', () => {
    for (const code of [
      'CONFLICT',
      'BAD_REQUEST',
      'VALIDATION_FAIL',
      'UNAUTHENTICATED',
      'NO_PERMISSION',
      'NOT_FOUND',
      'PAYLOAD_TOO_LARGE',
    ] as const) {
      assert.equal(RESTORE_FAILURES[code].kind, 'refused', code);
    }
    for (const code of [
      'LIMIT_EXCEEDED',
      'SERVICE_UNAVAILABLE',
      'FETCH_FAIL',
      'REQUEST_TIMEOUT',
      'NOT_JSON',
    ] as const) {
      assert.equal(RESTORE_FAILURES[code].kind, 'unknown', code);
    }
  });
});

describe('executeGridMapVersionRestore', () => {
  test('discards the session after two unknown outcomes and still refreshes versions', async () => {
    const session = makeSession();
    const submissionIds: string[] = [];
    let discarded = 0;
    let refreshed = 0;

    const result = await executeGridMapVersionRestore({
      session,
      createSubmissionId: () => 'sub-uuid-1',
      sendRestore: (submissionId) => {
        submissionIds.push(submissionId);
        return Promise.resolve(new Err(apiError('REQUEST_TIMEOUT')));
      },
      discardSession: () => {
        discarded += 1;
      },
      refreshVersions: () => {
        refreshed += 1;
      },
    });

    assert.deepEqual(result, { kind: 'reloaded' });
    assert.deepEqual(submissionIds, ['sub-uuid-1', 'sub-uuid-1']);
    assert.equal(discarded, 1);
    assert.equal(refreshed, 1);
    assert.equal(session.content.isLocked, false);
  });

  test('keeps the session and returns the error on a refused outcome without retrying', async () => {
    const session = makeSession();
    const error = apiError('NO_PERMISSION');
    let attempts = 0;
    let discarded = 0;
    let refreshed = 0;

    const result = await executeGridMapVersionRestore({
      session,
      sendRestore: () => {
        attempts += 1;
        return Promise.resolve(new Err(error));
      },
      discardSession: () => {
        discarded += 1;
      },
      refreshVersions: () => {
        refreshed += 1;
      },
    });

    assert.deepEqual(result, { kind: 'refused', error });
    assert.equal(attempts, 1);
    assert.equal(discarded, 0);
    assert.equal(refreshed, 1);
    assert.equal(session.content.isLocked, false);
  });

  test('succeeds on retry after a transient unknown error without discarding the session', async () => {
    const session = makeSession();
    let attempts = 0;
    let discarded = 0;
    let refreshed = 0;

    const result = await executeGridMapVersionRestore({
      session,
      sendRestore: () => {
        attempts += 1;
        return Promise.resolve(
          attempts === 1 ? new Err(apiError('SERVICE_UNAVAILABLE')) : new Ok({ seq: 42 }),
        );
      },
      discardSession: () => {
        discarded += 1;
      },
      refreshVersions: () => {
        refreshed += 1;
      },
    });

    assert.deepEqual(result, { kind: 'restored' });
    assert.equal(attempts, 2);
    assert.deepEqual(session.caughtUp, [42]);
    assert.equal(discarded, 0);
    assert.equal(refreshed, 1);
  });

  test('keeps the stopped session when catchUp returns false after server accepts restore', async () => {
    const session = makeSession({ catchUp: false });
    let discarded = 0;
    let refreshed = 0;

    const result = await executeGridMapVersionRestore({
      session,
      sendRestore: () => Promise.resolve(new Ok({ seq: 7 })),
      discardSession: () => {
        discarded += 1;
      },
      refreshVersions: () => {
        refreshed += 1;
      },
    });

    assert.deepEqual(result, { kind: 'session-stopped' });
    assert.equal(discarded, 0);
    assert.equal(refreshed, 1);
  });

  test('reports flush failure without sending restore or discarding session', async () => {
    const session = makeSession({ flush: false });
    let attempts = 0;
    let discarded = 0;
    let refreshed = 0;

    const result = await executeGridMapVersionRestore({
      session,
      sendRestore: () => {
        attempts += 1;
        return Promise.resolve(new Ok({ seq: 1 }));
      },
      discardSession: () => {
        discarded += 1;
      },
      refreshVersions: () => {
        refreshed += 1;
      },
    });

    assert.deepEqual(result, { kind: 'flush-failed' });
    assert.equal(attempts, 0);
    assert.equal(discarded, 0);
    assert.equal(refreshed, 1);
  });

  test('returns locked without misreporting flush-failed when content is already locked', async () => {
    const session = makeSession();
    session.content.setLocked(true);
    let attempts = 0;
    let discarded = 0;
    let refreshed = 0;

    const result = await executeGridMapVersionRestore({
      session,
      sendRestore: () => {
        attempts += 1;
        return Promise.resolve(new Ok({ seq: 1 }));
      },
      discardSession: () => {
        discarded += 1;
      },
      refreshVersions: () => {
        refreshed += 1;
      },
    });

    assert.deepEqual(result, { kind: 'locked' });
    assert.equal(attempts, 0);
    assert.equal(discarded, 0);
    assert.equal(refreshed, 0);
    assert.equal(session.content.isLocked, true);
  });
});

test('truncateVersionName trims and bounds unicode characters to 100', () => {
  assert.equal(truncateVersionName('  Hello  '), 'Hello');
  assert.equal(Array.from(truncateVersionName('🗺️'.repeat(120))).length, 100);
});
