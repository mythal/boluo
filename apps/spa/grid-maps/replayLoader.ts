import type {
  ApiError,
  DocumentReplayUpdates,
  DocumentSnapshot,
  DocumentTimeline,
  DocumentVersion,
} from '@boluo/api';
import { get } from '@boluo/api-browser';
import {
  createReadonlyGridMapStore,
  decodeGridMapBytes,
  decodeMapStepsBytes,
  GRID_MAP_DOCUMENT_FORMAT,
  type GridMap,
  GridMapReplay,
  type ReadonlyGridMapStore,
  type ReplayUpdate,
  transcribeGridMapReplay,
} from '@boluo/grid-map';
import type { Result } from '@boluo/utils/result';
import { decodeBase64 } from '../documents/base64';
import { type DocumentRef, STALLED_AFTER_MS } from '../documents/transport';

export const REPLAY_MAX_STEPS = 1500;
export const REPLAY_BATCH_LIMIT = 250;
export const REPLAY_CHECKPOINT_STRIDE = 125;

export interface ReplayApi {
  readonly timeline: (signal: AbortSignal) => Promise<Result<DocumentTimeline, ApiError>>;
  readonly snapshot: (
    seq: number,
    signal: AbortSignal,
  ) => Promise<Result<DocumentSnapshot, ApiError>>;
  readonly updates: (
    afterSeq: number,
    limit: number,
    signal: AbortSignal,
  ) => Promise<Result<DocumentReplayUpdates, ApiError>>;
}

export const createReplayApi = (ref: DocumentRef): ReplayApi => ({
  timeline: (signal) =>
    get('/documents/timeline', { ...ref }, { stalledAfterMs: STALLED_AFTER_MS, signal }),
  snapshot: (seq, signal) =>
    get(
      '/documents/replay_snapshot',
      { ...ref, seq },
      { stalledAfterMs: STALLED_AFTER_MS, signal },
    ),
  updates: (afterSeq, limit, signal) =>
    get(
      '/documents/replay_updates',
      { ...ref, afterSeq, limit },
      { stalledAfterMs: STALLED_AFTER_MS, signal },
    ),
});

export const chooseReplayStartSeq = (
  timeline: Pick<DocumentTimeline, 'firstReplaySeq' | 'headSeq' | 'checkpoints'>,
  maxSteps = REPLAY_MAX_STEPS,
): number => {
  const { firstReplaySeq, headSeq, checkpoints } = timeline;
  if (headSeq - firstReplaySeq <= maxSteps) return firstReplaySeq;
  const minSeq = headSeq - maxSteps;
  const stable = checkpoints
    .map((cp) => cp.seq)
    .filter(
      (seq) =>
        seq >= minSeq &&
        seq <= headSeq &&
        (seq === firstReplaySeq || seq % REPLAY_CHECKPOINT_STRIDE === 0),
    )
    .sort((a, b) => a - b);
  return stable[0] ?? firstReplaySeq;
};

export interface ReplayLoadProgress {
  readonly loaded: number;
  readonly total: number;
}

export interface ReplayController {
  readonly store: ReadonlyGridMapStore;
  readonly startSeq: number;
  readonly headSeq: number;
  readonly totalSteps: number;
  readonly truncatedHistory: boolean;
  readonly namedVersions: readonly DocumentVersion[];
  readonly getCurrentSeq: () => number;
  readonly getAuthorName: (seq: number) => string | null;
  readonly seekTo: (targetSeq: number) => number;
  readonly subscribeSeq: (listener: () => void) => () => void;
  readonly transcribe: (options: { readonly name: string; readonly gmMode: boolean }) => string;
}

export type LoadReplayResult =
  | { readonly kind: 'empty' }
  | { readonly kind: 'aborted' }
  | { readonly kind: 'ready'; readonly controller: ReplayController }
  | { readonly kind: 'error'; readonly reason: 'api'; readonly error: ApiError }
  | {
      readonly kind: 'error';
      readonly reason: 'incomplete' | 'unsupported-format' | 'broken-content';
    };

export const createReplayController = (params: {
  readonly replay: GridMapReplay;
  readonly baseMap: GridMap;
  readonly updates: readonly ReplayUpdate[];
  readonly checkpoints: readonly DocumentVersion[];
  readonly startSeq: number;
  readonly headSeq: number;
  readonly truncatedHistory: boolean;
  readonly namedVersions: readonly DocumentVersion[];
  readonly authors: Readonly<Record<string, string>>;
  readonly authorBySeq: ReadonlyMap<number, string | null>;
}): ReplayController => {
  const {
    replay,
    baseMap,
    updates,
    checkpoints,
    startSeq,
    headSeq,
    truncatedHistory,
    namedVersions,
    authors,
    authorBySeq,
  } = params;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const store = createReadonlyGridMapStore(() => replay.getMap({ gmMode: true }), subscribe);
  return {
    store,
    startSeq,
    headSeq,
    totalSteps: headSeq - startSeq,
    truncatedHistory,
    namedVersions,
    getCurrentSeq: () => replay.currentSeq,
    getAuthorName: (seq) => {
      const authorId = authorBySeq.get(seq);
      return authorId == null ? null : (authors[authorId] ?? null);
    },
    seekTo: (targetSeq) => {
      const prevSeq = replay.currentSeq;
      replay.seekTo(targetSeq);
      if (replay.currentSeq !== prevSeq) {
        for (const listener of listeners) listener();
      }
      return replay.currentSeq;
    },
    subscribeSeq: subscribe,
    transcribe: ({ name, gmMode }) =>
      transcribeGridMapReplay({
        name,
        baseMap,
        startSeq,
        updates,
        gmMode,
        authors,
        checkpoints,
      }),
  };
};

export interface LoadGridMapReplayOptions {
  readonly api: ReplayApi;
  readonly signal: AbortSignal;
  readonly onProgress?: (progress: ReplayLoadProgress) => void;
  readonly maxSteps?: number;
}

export const loadGridMapReplay = async ({
  api,
  signal,
  onProgress,
  maxSteps = REPLAY_MAX_STEPS,
}: LoadGridMapReplayOptions): Promise<LoadReplayResult> => {
  const timelineRes = await api.timeline(signal);
  if (signal.aborted) return { kind: 'aborted' };
  if (timelineRes.isErr) {
    return { kind: 'error', reason: 'api', error: timelineRes.err };
  }
  const timeline = timelineRes.some;
  if (timeline.headSeq <= timeline.firstReplaySeq) {
    return { kind: 'empty' };
  }

  const startSeq = chooseReplayStartSeq(timeline, maxSteps);
  const headSeq = timeline.headSeq;
  const totalSteps = headSeq - startSeq;
  onProgress?.({ loaded: 0, total: totalSteps });

  const requestUpdates = (afterSeq: number) =>
    api.updates(afterSeq, Math.min(REPLAY_BATCH_LIMIT, headSeq - afterSeq), signal);
  // A page may be cut short by its size, so only the first one can be requested ahead.
  const [snapshotRes, firstPageRes] = await Promise.all([
    api.snapshot(startSeq, signal),
    requestUpdates(startSeq),
  ]);
  if (signal.aborted) return { kind: 'aborted' };
  if (snapshotRes.isErr) {
    return { kind: 'error', reason: 'api', error: snapshotRes.err };
  }
  const snapshot = snapshotRes.some;
  if (snapshot.format !== GRID_MAP_DOCUMENT_FORMAT) {
    return { kind: 'error', reason: 'unsupported-format' };
  }

  let baseMap;
  try {
    baseMap = decodeGridMapBytes(decodeBase64(snapshot.state));
  } catch {
    return { kind: 'error', reason: 'broken-content' };
  }

  const updates: ReplayUpdate[] = [];
  const authorBySeq = new Map<number, string | null>();
  let cursor = startSeq;

  while (cursor < headSeq) {
    const batchRes = cursor === startSeq ? firstPageRes : await requestUpdates(cursor);
    if (signal.aborted) return { kind: 'aborted' };
    if (batchRes.isErr) {
      return { kind: 'error', reason: 'api', error: batchRes.err };
    }
    const page = batchRes.some;
    const bounded = page.updates.filter((update) => update.seq <= headSeq);
    if (bounded.length === 0) {
      return { kind: 'error', reason: 'incomplete' };
    }
    for (const update of bounded) {
      if (update.seq !== cursor + 1) {
        return { kind: 'error', reason: 'incomplete' };
      }
      if (update.format !== GRID_MAP_DOCUMENT_FORMAT) {
        return { kind: 'error', reason: 'unsupported-format' };
      }
      try {
        const steps = decodeMapStepsBytes(decodeBase64(update.payload));
        updates.push({
          seq: update.seq,
          authorId: update.authorId,
          created: update.created,
          steps,
        });
      } catch {
        return { kind: 'error', reason: 'broken-content' };
      }
      authorBySeq.set(update.seq, update.authorId);
      cursor = update.seq;
    }
    onProgress?.({ loaded: cursor - startSeq, total: totalSteps });
    if (cursor < headSeq && !page.hasMore) {
      return { kind: 'error', reason: 'incomplete' };
    }
  }

  const replay = new GridMapReplay(baseMap, startSeq);
  try {
    replay.appendUpdates(updates);
    replay.seekTo(headSeq);
  } catch {
    return { kind: 'error', reason: 'broken-content' };
  }

  const checkpointsInRange = timeline.checkpoints
    .filter((cp) => cp.seq >= startSeq && cp.seq <= headSeq)
    .sort((a, b) => a.seq - b.seq);
  const namedVersions = checkpointsInRange.filter((cp) => cp.name != null);

  const controller = createReplayController({
    replay,
    baseMap,
    updates,
    checkpoints: checkpointsInRange,
    startSeq,
    headSeq,
    truncatedHistory: startSeq > timeline.firstReplaySeq,
    namedVersions,
    authors: timeline.authors,
    authorBySeq,
  });
  return { kind: 'ready', controller };
};
