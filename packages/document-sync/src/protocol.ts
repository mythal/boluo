/** Maximum decoded payload of one atomic append, matching the server. */
export const MAX_UPDATE_BYTES = 1024 * 1024;
/** Leaves room for the step around a whole map of the maximum size. */
export const GRID_MAP_MAX_UPDATE_BYTES = MAX_UPDATE_BYTES + 64 * 1024;

export interface DocumentUpdate {
  readonly seq: number;
  readonly submissionId: string;
  readonly authorId: string | null;
  readonly format: number;
  readonly payload: Uint8Array;
}

export interface DocumentSnapshot {
  readonly seq: number;
  readonly format: number;
  readonly state: Uint8Array;
}

export interface OpenedDocument {
  readonly snapshot: DocumentSnapshot | null;
  /** Everything after the snapshot, up to `headSeq`. */
  readonly updates: readonly DocumentUpdate[];
  readonly headSeq: number;
  /** The last update which moved coordinates or replaced the content, or 0. */
  readonly layoutSeq: number;
}

export type Continuation =
  | {
      readonly type: 'Updates';
      readonly updates: readonly DocumentUpdate[];
      readonly headSeq: number;
    }
  /** Some of the updates asked for no longer exist, so the document has to be opened again. */
  | { readonly type: 'Reset' };

export type AppendPrecondition =
  { readonly type: 'Merge' } | { readonly type: 'AtSeq'; readonly baseSeq: number };

export interface AppendRequest {
  readonly submissionId: string;
  readonly precondition: AppendPrecondition;
  readonly knownSeq: number;
  readonly format: number;
  readonly payload: Uint8Array;
}

/** The submission itself cannot be stored. Another one may be. */
export type Rejection = 'too-large' | 'invalid';

export type AppendResult =
  | {
      readonly type: 'Accepted';
      /** The original position when the server already had this submission. */
      readonly seq: number;
      /** Everything after `knownSeq`, including this submission. */
      readonly continuation: Continuation;
    }
  | {
      readonly type: 'Stale';
      /** Everything after `knownSeq`, so the client can rebase and submit again. */
      readonly continuation: Continuation;
    }
  /** No attempt to send this submission was stored. */
  | { readonly type: 'Rejected'; readonly reason: Rejection };

/** The user has no access to the document, whatever the request contains. */
export type Refusal = 'no-permission' | 'not-found' | 'archived';

export type Outcome<T> =
  | { readonly kind: 'ok'; readonly value: T }
  /** The server may or may not have handled the request: network errors, timeouts and 5xx. */
  | { readonly kind: 'unknown' }
  | { readonly kind: 'refused'; readonly reason: Refusal };

/** Every call must settle, so the implementation has to set a timeout. */
export interface DocumentTransport {
  open(signal?: AbortSignal): Promise<Outcome<OpenedDocument>>;
  append(request: AppendRequest, signal?: AbortSignal): Promise<Outcome<AppendResult>>;
  updates(afterSeq: number, signal?: AbortSignal): Promise<Outcome<Continuation>>;
}

/** Whether the updates run from the one after `afterSeq` to `headSeq` without a gap. */
export const isContiguous = (
  afterSeq: number,
  updates: readonly DocumentUpdate[],
  headSeq: number,
): boolean =>
  afterSeq + updates.length === headSeq &&
  updates.every((update, index) => update.seq === afterSeq + index + 1);
