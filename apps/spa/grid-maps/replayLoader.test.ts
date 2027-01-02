import type { ApiError, DocumentReplayUpdate, DocumentTimeline, DocumentVersion } from '@boluo/api';
import {
  ChangeSet,
  commandToSteps,
  createGridMap,
  encodeGridMapBytes,
  encodeMapSteps,
  GRID_MAP_DOCUMENT_FORMAT,
} from '@boluo/grid-map';
import { Err, Ok } from '@boluo/utils/result';
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';
import { encodeBase64 } from '../documents/base64';
import {
  chooseReplayStartSeq,
  loadGridMapReplay,
  REPLAY_BATCH_LIMIT,
  type ReplayApi,
} from './replayLoader';

const checkpoint = (seq: number, name: string | null = null): DocumentVersion => ({
  seq,
  name,
  namedBy: name == null ? null : 'gm',
  created: '2026-01-01T00:00:00Z',
});

const makeUpdate = (
  seq: number,
  x: number,
  bg: string,
  authorId = 'alice',
  created = `2026-01-01T00:00:${String(seq % 60).padStart(2, '0')}Z`,
): DocumentReplayUpdate => {
  const base = createGridMap(10, 10);
  const cs = new ChangeSet(base);
  cs.set('terrain', x % 10, Math.floor(x / 10) % 10, { text: '', badge: '', fg: null, bg });
  const payload = encodeBase64(encodeMapSteps(commandToSteps(cs.toCommand('paint')!, base)));
  return {
    seq,
    authorId,
    format: GRID_MAP_DOCUMENT_FORMAT,
    payload,
    created,
  };
};

describe('chooseReplayStartSeq', () => {
  test('uses firstReplaySeq when total history is within the max step budget', () => {
    assert.equal(
      chooseReplayStartSeq({
        firstReplaySeq: 1,
        headSeq: 1501,
        checkpoints: [checkpoint(1), checkpoint(125), checkpoint(250)],
      }),
      1,
    );
  });

  test('picks the earliest stable checkpoint (firstReplaySeq or multiple of 125) >= headSeq - 1500', () => {
    assert.equal(
      chooseReplayStartSeq({
        firstReplaySeq: 1,
        headSeq: 1700,
        checkpoints: [
          checkpoint(1),
          checkpoint(125),
          checkpoint(210, 'Named'),
          checkpoint(250),
          checkpoint(375),
        ],
      }),
      250,
    );
  });
});

describe('loadGridMapReplay', () => {
  test('returns empty when headSeq <= firstReplaySeq', async () => {
    const api: ReplayApi = {
      timeline: () =>
        Promise.resolve(
          new Ok<DocumentTimeline>({
            firstReplaySeq: 1,
            headSeq: 1,
            checkpoints: [checkpoint(1)],
            authors: {},
          }),
        ),
      snapshot: () => assert.fail('should not request snapshot'),
      updates: () => assert.fail('should not request updates'),
    };
    const result = await loadGridMapReplay({ api, signal: new AbortController().signal });
    assert.deepEqual(result, { kind: 'empty' });
  });

  test('stops exactly at headSeq even if peers append newer updates during loading', async () => {
    const initial = createGridMap(10, 10);
    const snapshotBytes = encodeBase64(encodeGridMapBytes(initial));
    const updatesAll = [
      makeUpdate(2, 0, '#111111', 'alice'),
      makeUpdate(3, 1, '#222222', 'bob'),
      makeUpdate(4, 2, '#333333', 'alice'),
      // Extra updates committed after timeline snapshot!
      makeUpdate(5, 3, '#444444', 'bob'),
      makeUpdate(6, 4, '#555555', 'bob'),
    ];
    const requestedLimits: number[] = [];
    const progress: Array<{ loaded: number; total: number }> = [];

    const api: ReplayApi = {
      timeline: () =>
        Promise.resolve(
          new Ok<DocumentTimeline>({
            firstReplaySeq: 1,
            headSeq: 4,
            checkpoints: [checkpoint(1), checkpoint(3, 'Midpoint'), checkpoint(6, 'Future')],
            authors: { alice: 'Alice', bob: 'Bob' },
          }),
        ),
      snapshot: (seq) => {
        assert.equal(seq, 1);
        return Promise.resolve(
          new Ok({ seq: 1, format: GRID_MAP_DOCUMENT_FORMAT, state: snapshotBytes }),
        );
      },
      updates: (afterSeq, limit) => {
        requestedLimits.push(limit);
        // Simulate server returning updates even beyond headSeq if we didn't filter.
        const page = updatesAll.filter((u) => u.seq > afterSeq);
        return Promise.resolve(new Ok({ updates: page, hasMore: false }));
      },
    };

    const result = await loadGridMapReplay({
      api,
      signal: new AbortController().signal,
      onProgress: (p) => progress.push(p),
    });

    assert.equal(result.kind, 'ready');
    assert.deepEqual(requestedLimits, [3]);
    assert.deepEqual(progress, [
      { loaded: 0, total: 3 },
      { loaded: 3, total: 3 },
    ]);
    const { controller } = result;
    assert.equal(controller.startSeq, 1);
    assert.equal(controller.headSeq, 4);
    assert.equal(controller.totalSteps, 3);
    assert.equal(controller.getCurrentSeq(), 4);
    assert.deepEqual(
      controller.namedVersions.map((v) => v.seq),
      [3],
    );
    assert.equal(controller.getAuthorName(3), 'Bob');
    assert.equal(controller.store.getSnapshot().map.layers[0]?.cells['2,0']?.bg, '#333333');
    assert.equal(controller.store.getSnapshot().map.layers[0]?.cells['3,0'], undefined);

    // Seeking updates the readonly store snapshot synchronously and caches per map reference.
    const headSnap = controller.store.getSnapshot();
    assert.equal(controller.store.getSnapshot(), headSnap);
    controller.seekTo(2);
    const seq2Snap = controller.store.getSnapshot();
    assert.notEqual(seq2Snap, headSnap);
    assert.equal(seq2Snap.map.layers[0]?.cells['0,0']?.bg, '#111111');
    assert.equal(seq2Snap.map.layers[0]?.cells['1,0'], undefined);

    const transcript = controller.transcribe({ name: 'Battle Map', gmMode: true });
    assert.equal(controller.getCurrentSeq(), 2);
    assert.match(transcript, /^# boluo\.grid-map\.transcript v1\n/);
    assert.match(transcript, /# map: "Battle Map" \| grid: square 10x10 \| view: gm/);
    assert.match(transcript, /#2 \[2026-01-01T00:00:02Z\] "Alice" paint on terrain: A1 bg=#111111/);
    assert.match(transcript, /#3 \[2026-01-01T00:00:03Z\] "Bob" paint on terrain: B1 bg=#222222/);
    assert.match(transcript, /@version seq=3 \[2026-01-01T00:00:00Z\] "Midpoint"/);
    assert.match(transcript, /#4 \[2026-01-01T00:00:04Z\] "Alice" paint on terrain: C1 bg=#333333/);
  });

  test('fails with incomplete error when server returns hasMore: false before reaching headSeq', async () => {
    const initial = createGridMap(10, 10);
    const snapshotBytes = encodeBase64(encodeGridMapBytes(initial));
    const api: ReplayApi = {
      timeline: () =>
        Promise.resolve(
          new Ok<DocumentTimeline>({
            firstReplaySeq: 1,
            headSeq: 5,
            checkpoints: [checkpoint(1)],
            authors: {},
          }),
        ),
      snapshot: () =>
        Promise.resolve(new Ok({ seq: 1, format: GRID_MAP_DOCUMENT_FORMAT, state: snapshotBytes })),
      updates: () =>
        Promise.resolve(
          new Ok({
            updates: [makeUpdate(2, 0, '#111111'), makeUpdate(3, 1, '#222222')],
            hasMore: false,
          }),
        ),
    };

    const result = await loadGridMapReplay({ api, signal: new AbortController().signal });
    assert.deepEqual(result, { kind: 'error', reason: 'incomplete' });
  });

  test('returns aborted when signal is aborted during loading', async () => {
    const abortController = new AbortController();
    const api: ReplayApi = {
      timeline: (signal) => {
        abortController.abort();
        assert.equal(signal.aborted, true);
        return Promise.resolve(
          new Ok<DocumentTimeline>({
            firstReplaySeq: 1,
            headSeq: 4,
            checkpoints: [checkpoint(1)],
            authors: {},
          }),
        );
      },
      snapshot: () => assert.fail('should not request snapshot after abort'),
      updates: () => assert.fail('should not request updates after abort'),
    };

    const result = await loadGridMapReplay({ api, signal: abortController.signal });
    assert.deepEqual(result, { kind: 'aborted' });
  });

  test('returns api error when timeline, snapshot, or updates fails', async () => {
    const error = { code: 'NO_PERMISSION', message: 'Forbidden' } as ApiError;
    const api: ReplayApi = {
      timeline: () => Promise.resolve(new Err(error)),
      snapshot: () => assert.fail('should not request snapshot'),
      updates: () => assert.fail('should not request updates'),
    };

    const result = await loadGridMapReplay({ api, signal: new AbortController().signal });
    assert.deepEqual(result, { kind: 'error', reason: 'api', error });
  });

  test('returns unsupported-format for unknown snapshot or update format', async () => {
    const initial = createGridMap(10, 10);
    const snapshotBytes = encodeBase64(encodeGridMapBytes(initial));

    const badSnapshotApi: ReplayApi = {
      timeline: () =>
        Promise.resolve(
          new Ok<DocumentTimeline>({
            firstReplaySeq: 1,
            headSeq: 2,
            checkpoints: [checkpoint(1)],
            authors: {},
          }),
        ),
      snapshot: () =>
        Promise.resolve(
          new Ok({ seq: 1, format: GRID_MAP_DOCUMENT_FORMAT + 1, state: snapshotBytes }),
        ),
      updates: () =>
        Promise.resolve(new Ok({ updates: [makeUpdate(2, 0, '#111111')], hasMore: false })),
    };
    assert.deepEqual(
      await loadGridMapReplay({ api: badSnapshotApi, signal: new AbortController().signal }),
      { kind: 'error', reason: 'unsupported-format' },
    );

    const badUpdateApi: ReplayApi = {
      timeline: () =>
        Promise.resolve(
          new Ok<DocumentTimeline>({
            firstReplaySeq: 1,
            headSeq: 2,
            checkpoints: [checkpoint(1)],
            authors: {},
          }),
        ),
      snapshot: () =>
        Promise.resolve(new Ok({ seq: 1, format: GRID_MAP_DOCUMENT_FORMAT, state: snapshotBytes })),
      updates: () =>
        Promise.resolve(
          new Ok({
            updates: [{ ...makeUpdate(2, 0, '#111111'), format: GRID_MAP_DOCUMENT_FORMAT + 1 }],
            hasMore: false,
          }),
        ),
    };
    assert.deepEqual(
      await loadGridMapReplay({ api: badUpdateApi, signal: new AbortController().signal }),
      { kind: 'error', reason: 'unsupported-format' },
    );
  });

  test('paginates across multiple batches when total steps exceed REPLAY_BATCH_LIMIT', async () => {
    const total = REPLAY_BATCH_LIMIT + 50;
    const initial = createGridMap(10, 10);
    const snapshotBytes = encodeBase64(encodeGridMapBytes(initial));
    const singleUpdate = makeUpdate(2, 0, '#123456', 'alice');
    const requested: Array<{ afterSeq: number; limit: number }> = [];
    const progress: Array<{ loaded: number; total: number }> = [];

    const api: ReplayApi = {
      timeline: () =>
        Promise.resolve(
          new Ok<DocumentTimeline>({
            firstReplaySeq: 1,
            headSeq: 1 + total,
            checkpoints: [checkpoint(1)],
            authors: { alice: 'Alice' },
          }),
        ),
      snapshot: () =>
        Promise.resolve(new Ok({ seq: 1, format: GRID_MAP_DOCUMENT_FORMAT, state: snapshotBytes })),
      updates: (afterSeq, limit) => {
        requested.push({ afterSeq, limit });
        const count = Math.min(limit, 1 + total - afterSeq);
        const page = Array.from({ length: count }, (_, idx) => ({
          ...singleUpdate,
          seq: afterSeq + idx + 1,
        }));
        const hasMore = afterSeq + count < 1 + total;
        return Promise.resolve(new Ok({ updates: page, hasMore }));
      },
    };

    const result = await loadGridMapReplay({
      api,
      signal: new AbortController().signal,
      onProgress: (p) => progress.push(p),
    });

    assert.equal(result.kind, 'ready');
    assert.deepEqual(requested, [
      { afterSeq: 1, limit: REPLAY_BATCH_LIMIT },
      { afterSeq: 1 + REPLAY_BATCH_LIMIT, limit: 50 },
    ]);
    assert.deepEqual(progress, [
      { loaded: 0, total },
      { loaded: REPLAY_BATCH_LIMIT, total },
      { loaded: total, total },
    ]);
    assert.equal(result.controller.totalSteps, total);
    assert.equal(result.controller.getCurrentSeq(), 1 + total);
  });
});
