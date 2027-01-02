import { MAX_UPDATE_BYTES } from '@boluo/document-sync';
import type {
  ApiError,
  ApiErrorCode,
  Continuation,
  DocumentSnapshot,
  DocumentUpdate,
} from '@boluo/api';
import type { get, post } from '@boluo/api-browser';
import type {
  AppendResult,
  DocumentSnapshot as SyncedSnapshot,
  DocumentTransport,
  DocumentUpdate as SyncedUpdate,
  Outcome,
  Refusal,
  Rejection,
} from '@boluo/document-sync';
import type { Result } from '@boluo/utils/result';
import { decodeBase64, encodeBase64 } from './base64';

export interface DocumentRef {
  readonly spaceId: string;
  readonly documentId: string;
}

export interface DocumentApi {
  readonly get: typeof get;
  readonly post: typeof post;
}

export const STALLED_AFTER_MS = 45_000;
/** Sending a large payload gets more time. The server allows for the same rate. */
const SLOWEST_UPLOAD_BYTES_PER_MS = 32;

export type FailedRead = Exclude<Outcome<never>, { kind: 'ok' }>;

const UNKNOWN: FailedRead = { kind: 'unknown' };

const refused = (reason: Refusal): FailedRead => ({ kind: 'refused', reason });

const rejected = (reason: Rejection): Outcome<AppendResult> => ({
  kind: 'ok',
  value: { type: 'Rejected', reason },
});

export const READ_FAILURES = {
  UNAUTHENTICATED: refused('no-permission'),
  NO_PERMISSION: refused('no-permission'),
  NOT_FOUND: refused('not-found'),
  FETCH_FAIL: UNKNOWN,
  REQUEST_TIMEOUT: UNKNOWN,
  SERVICE_UNAVAILABLE: UNKNOWN,
  LIMIT_EXCEEDED: UNKNOWN,
  UNEXPECTED: UNKNOWN,
  // Also what a server failing without a proper response gives.
  NOT_JSON: UNKNOWN,
  CONFLICT: UNKNOWN,
  BAD_REQUEST: UNKNOWN,
  VALIDATION_FAIL: UNKNOWN,
  METHOD_NOT_ALLOWED: UNKNOWN,
  PAYLOAD_TOO_LARGE: UNKNOWN,
} satisfies Record<ApiErrorCode, FailedRead>;

const APPEND_FAILURES = {
  ...READ_FAILURES,
  CONFLICT: refused('archived'),
  PAYLOAD_TOO_LARGE: rejected('too-large'),
  BAD_REQUEST: rejected('invalid'),
  VALIDATION_FAIL: rejected('invalid'),
} satisfies Record<ApiErrorCode, Outcome<AppendResult>>;

const settle = async <T, U>(
  request: Promise<Result<T, ApiError>>,
  failures: Record<ApiErrorCode, Outcome<U>>,
  read: (value: T) => U,
): Promise<Outcome<U>> => {
  const result = await request;
  return result.isOk ? { kind: 'ok', value: read(result.some) } : failures[result.err.code];
};

export const readSnapshot = ({ state, ...rest }: DocumentSnapshot): SyncedSnapshot => ({
  ...rest,
  state: decodeBase64(state),
});

const readUpdate = ({ payload, ...rest }: DocumentUpdate): SyncedUpdate => ({
  ...rest,
  payload: decodeBase64(payload),
});

const readContinuation = (continuation: Continuation) =>
  continuation.type === 'Reset'
    ? continuation
    : { ...continuation, updates: continuation.updates.map(readUpdate) };

export interface DocumentTransportOptions {
  readonly maxUpdateBytes?: number;
}

export const documentTransport = (
  ref: DocumentRef,
  api: DocumentApi,
  options: DocumentTransportOptions = {},
): DocumentTransport => {
  const maxUpdateBytes = options.maxUpdateBytes ?? MAX_UPDATE_BYTES;
  return {
    open: (signal) =>
      settle(
        api.get('/documents/open', { ...ref }, { stalledAfterMs: STALLED_AFTER_MS, signal }),
        READ_FAILURES,
        ({ snapshot, updates, headSeq, layoutSeq }) => ({
          snapshot: snapshot && readSnapshot(snapshot),
          updates: updates.map(readUpdate),
          headSeq,
          layoutSeq,
        }),
      ),
    updates: (afterSeq, signal) =>
      settle(
        api.get(
          '/documents/updates',
          { ...ref, afterSeq },
          { stalledAfterMs: STALLED_AFTER_MS, signal },
        ),
        READ_FAILURES,
        readContinuation,
      ),
    append: ({ payload, ...submission }, signal) => {
      if (payload.length > maxUpdateBytes) return Promise.resolve(rejected('too-large'));
      const encoded = encodeBase64(payload);
      return settle(
        api.post(
          '/documents/append',
          null,
          { ...ref, ...submission, payload: encoded },
          {
            stalledAfterMs: STALLED_AFTER_MS + encoded.length / SLOWEST_UPLOAD_BYTES_PER_MS,
            signal,
          },
        ),
        APPEND_FAILURES,
        (outcome): AppendResult =>
          outcome.type === 'Accepted'
            ? {
                type: 'Accepted',
                seq: outcome.seq,
                continuation: readContinuation(outcome.continuation),
              }
            : {
                type: 'Stale',
                continuation: readContinuation(outcome.continuation),
              },
      );
    },
  };
};

/** Sends nothing for the user while someone else is logged in. */
export const ownTransport = (
  transport: DocumentTransport,
  isCurrentUser: () => boolean,
): DocumentTransport => {
  const refusal = Promise.resolve(refused('no-permission'));
  return {
    open: (signal) => (isCurrentUser() ? transport.open(signal) : refusal),
    append: (request, signal) => (isCurrentUser() ? transport.append(request, signal) : refusal),
    updates: (afterSeq, signal) =>
      isCurrentUser() ? transport.updates(afterSeq, signal) : refusal,
  };
};
