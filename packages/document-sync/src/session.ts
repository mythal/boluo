import { type DocumentContent, type Submission } from './content';
import {
  type Continuation,
  type DocumentTransport,
  type DocumentUpdate,
  type OpenedDocument,
  type Outcome,
  type Refusal,
  type Rejection,
  isContiguous,
} from './protocol';

const COMMIT_AFTER_PAUSE_MS = 500;
const COMMIT_AT_LATEST_MS = 1500;
const FIRST_RETRY_MS = 1000;
const LONGEST_RETRY_MS = 30_000;

export type StopReason = Refusal | Rejection | 'unsupported-format' | 'broken-content';

/** What lets the document go on: the next edit, `resume`, or only a new session after a reload. */
export type Recovery = 'edit' | 'resume' | 'reload';

export type SessionStatus =
  | { readonly kind: 'loading' }
  /** Nothing to show yet; loading is retried. */
  | { readonly kind: 'load-failed' }
  /** Nothing to show, and loading is not retried. */
  | { readonly kind: 'cannot-open'; readonly reason: StopReason; readonly recovery: Recovery }
  | { readonly kind: 'saved' }
  | { readonly kind: 'saving' }
  | { readonly kind: 'retrying' }
  | {
      readonly kind: 'stopped';
      readonly reason: StopReason;
      readonly recovery: Recovery;
      readonly hasUnsavedEdits: boolean;
    }
  /** Edits go nowhere anymore. Whoever still shows this session has to acquire a new one. */
  | { readonly kind: 'disposed' };

export interface SessionOptions<Content extends DocumentContent> {
  readonly transport: DocumentTransport;
  /** The content calls `onEdit` after each local edit, but not for changes the session makes. */
  readonly createContent: (onEdit: () => void) => Content;
  readonly createSubmissionId: () => string;
  /** Receives what the content threw when the session stops with `broken-content`. */
  readonly onContentError: (error: unknown) => void;
  readonly random?: () => number;
}

type Timer = ReturnType<typeof setTimeout>;

type Position =
  | { readonly kind: 'unopened' }
  | { readonly kind: 'at'; readonly seq: number }
  /** The content is shown, but only opening the document again can continue it. */
  | { readonly kind: 'lost' };

type Activity =
  | { readonly kind: 'idle' }
  | { readonly kind: 'requesting'; readonly resumed: boolean; readonly abort: AbortController }
  | { readonly kind: 'backing-off'; readonly timer: Timer }
  | { readonly kind: 'disposed' };

type Halt =
  /**
   * Updates from others still arrive. The submission stays as it is, since an earlier attempt
   * whose response was lost may have been stored.
   */
  | { readonly kind: 'submitting-refused'; readonly reason: Refusal }
  /** Updates from others still arrive. The next edit leads to a different submission. */
  | { readonly kind: 'submission-rejected'; readonly reason: Rejection }
  | { readonly kind: 'reading-refused'; readonly reason: Refusal }
  /** This client cannot continue; only a new session can. */
  | { readonly kind: 'failed'; readonly reason: 'unsupported-format' | 'broken-content' };

interface UnconfirmedSubmission extends Submission {
  readonly id: string;
  readonly lastEdit: number;
  /** The seq assigned by the server once `append` returned `Accepted`, even if continuation reset. */
  readonly acceptedSeq?: number;
}

interface Flush {
  readonly lastEdit: number;
  readonly resolve: (saved: boolean) => void;
}

const RECOVERY = {
  'submitting-refused': 'resume',
  'submission-rejected': 'edit',
  'reading-refused': 'resume',
  failed: 'reload',
} satisfies Record<Halt['kind'], Recovery>;

const IDLE: Activity = { kind: 'idle' };
const UNKNOWN = { kind: 'unknown' } as const;

const isComplete = ({ snapshot, updates, headSeq }: OpenedDocument): boolean =>
  isContiguous(snapshot?.seq ?? 0, updates, headSeq);

const isSameStatus = (a: SessionStatus, b: SessionStatus): boolean => {
  if (a.kind === 'cannot-open') {
    return b.kind === 'cannot-open' && a.reason === b.reason && a.recovery === b.recovery;
  }
  if (a.kind !== 'stopped') return a.kind === b.kind;
  return (
    b.kind === 'stopped' &&
    a.reason === b.reason &&
    a.recovery === b.recovery &&
    a.hasUnsavedEdits === b.hasUnsavedEdits
  );
};

/**
 * Keeps one document in sync with at most one request in flight. Everything that happens only
 * changes state; `startNextRequest` alone decides what to send from that state.
 */
export class DocumentSession<Content extends DocumentContent = DocumentContent> {
  readonly content: Content;

  private position: Position = { kind: 'unopened' };
  private activity: Activity = IDLE;
  private halt: Halt | null = null;
  private submission: UnconfirmedSubmission | null = null;

  /** Edits are numbered from 1. */
  private lastEdit = 0;
  private lastConfirmedEdit = 0;
  /** Set while pending edits wait for a pause in typing. */
  private commitTimers: { readonly pause: Timer; readonly latest: Timer } | null = null;

  /** The newest sequence number heard of since the last request started. */
  private heardSeq = 0;
  private failures = 0;

  private flushes: readonly Flush[] = [];
  private readonly listeners = new Set<() => void>();
  private status: SessionStatus = { kind: 'loading' };

  constructor(private readonly options: SessionOptions<Content>) {
    this.content = options.createContent(() => this.recordEdit());
    this.advance();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): SessionStatus => this.status;

  get hasUnsavedEdits(): boolean {
    return this.lastConfirmedEdit < this.lastEdit;
  }

  /** The server announced an update. */
  hint(seq: number): void {
    this.hear(seq);
    this.advance();
  }

  /** Announcements may have been missed. A failing request still waits for its next attempt. */
  poll(): void {
    this.hint(Infinity);
  }

  /** The network may be back, so ask right away. */
  poke(): void {
    this.hear(Infinity);
    this.failures = 0;
    if (this.activity.kind === 'backing-off') {
      clearTimeout(this.activity.timer);
      this.activity = IDLE;
    }
    this.advance();
  }

  /** What the server refused may be allowed now, such as after the document's metadata changed. */
  resume(): void {
    if (this.activity.kind === 'requesting') this.activity = { ...this.activity, resumed: true };
    if (this.halt == null || this.halt.kind === 'failed') return;
    this.halt = null;
    this.poke();
  }

  /**
   * Saves without waiting for a pause. Resolves to whether every edit made before the call is
   * confirmed; `false` means that the session stopped first.
   */
  flush(): Promise<boolean> {
    this.stopCommitTimers();
    return new Promise((resolve) => {
      this.flushes = [...this.flushes, { lastEdit: this.lastEdit, resolve }];
      this.advance();
    });
  }

  /** Abandons unsaved edits. */
  dispose(): void {
    this.stopCommitTimers();
    if (this.activity.kind === 'backing-off') clearTimeout(this.activity.timer);
    if (this.activity.kind === 'requesting') this.activity.abort.abort();
    this.activity = { kind: 'disposed' };
    this.publish();
  }

  private recordEdit(): void {
    if (this.activity.kind === 'disposed') return;
    this.lastEdit += 1;
    if (this.halt?.kind === 'submission-rejected') this.halt = null;
    const commit = () => {
      this.stopCommitTimers();
      this.advance();
    };
    if (this.commitTimers != null) clearTimeout(this.commitTimers.pause);
    this.commitTimers = {
      pause: setTimeout(commit, COMMIT_AFTER_PAUSE_MS),
      latest: this.commitTimers?.latest ?? setTimeout(commit, COMMIT_AT_LATEST_MS),
    };
    this.publish();
  }

  private stopCommitTimers(): void {
    if (this.commitTimers == null) return;
    clearTimeout(this.commitTimers.pause);
    clearTimeout(this.commitTimers.latest);
    this.commitTimers = null;
  }

  private hear(seq: number): void {
    this.heardSeq = Math.max(this.heardSeq, seq);
  }

  private advance(): void {
    if (this.activity.kind === 'idle') this.guardContent(() => this.startNextRequest());
    this.publish();
  }

  private startNextRequest(): void {
    const { transport } = this.options;
    const { position, heardSeq } = this;
    if (this.halt?.kind === 'reading-refused' || this.halt?.kind === 'failed') return;
    if (position.kind !== 'at') {
      void this.request(
        async (signal) => {
          const outcome = await transport.open(signal);
          return outcome.kind === 'ok' && !isComplete(outcome.value) ? UNKNOWN : outcome;
        },
        (opened) => this.receiveDocument(opened),
        'reading-refused',
      );
      return;
    }
    const knownSeq = position.seq;
    if (this.halt == null) this.submission ??= this.takeSubmission();
    if (this.halt == null && this.submission != null) {
      const { id: submissionId, format, payload } = this.submission;
      void this.request(
        (signal) => transport.append({ submissionId, knownSeq, format, payload }, signal),
        (result) => {
          if (result.type === 'Accepted') {
            this.receiveAccepted(knownSeq, result.seq, result.continuation);
          } else {
            this.hear(heardSeq);
            this.withdrawSubmission(result.reason);
          }
        },
        'submitting-refused',
      );
    } else if (heardSeq > knownSeq) {
      void this.request(
        (signal) => transport.updates(knownSeq, signal),
        (continuation) => this.receiveContinuation(knownSeq, continuation),
        'reading-refused',
      );
    }
  }

  private takeSubmission(): UnconfirmedSubmission | null {
    if (!this.hasUnsavedEdits || this.commitTimers != null) return null;
    const submission = this.content.takeSubmission();
    if (submission == null) {
      this.lastConfirmedEdit = this.lastEdit;
      return null;
    }
    return { ...submission, id: this.options.createSubmissionId(), lastEdit: this.lastEdit };
  }

  private async request<T>(
    send: (signal: AbortSignal) => Promise<Outcome<T>>,
    receive: (value: T) => void,
    refusal: 'reading-refused' | 'submitting-refused',
  ): Promise<void> {
    const heardBefore = this.heardSeq;
    const abort = new AbortController();
    this.heardSeq = 0;
    this.activity = { kind: 'requesting', resumed: false, abort };
    const outcome = await send(abort.signal).catch(() => UNKNOWN);
    this.finishRequest(outcome, heardBefore, receive, refusal);
  }

  private finishRequest<T>(
    outcome: Outcome<T>,
    heardBefore: number,
    receive: (value: T) => void,
    refusal: 'reading-refused' | 'submitting-refused',
  ): void {
    if (this.activity.kind !== 'requesting') return;
    const { resumed } = this.activity;
    if (outcome.kind === 'ok') this.guardContent(() => receive(outcome.value));
    else this.hear(heardBefore);
    // A refusal from before `resume` says nothing about now, so ask again.
    if (outcome.kind === 'refused' && !resumed) {
      this.halt = { kind: refusal, reason: outcome.reason };
    }
    if (outcome.kind === 'unknown') {
      this.backOff();
    } else {
      this.failures = 0;
      this.activity = IDLE;
    }
    this.advance();
  }

  private backOff(): void {
    const longest = Math.min(LONGEST_RETRY_MS, FIRST_RETRY_MS * 2 ** this.failures);
    const delay = longest * (0.5 + 0.5 * (this.options.random ?? Math.random)());
    this.failures += 1;
    const timer = setTimeout(() => {
      this.activity = IDLE;
      this.advance();
    }, delay);
    this.activity = { kind: 'backing-off', timer };
  }

  private receiveDocument({ snapshot, updates }: OpenedDocument): void {
    const wasUnopened = this.position.kind === 'unopened';
    if (snapshot != null && !this.content.canRead(snapshot.format)) {
      this.halt = { kind: 'failed', reason: 'unsupported-format' };
      return;
    }
    if (wasUnopened && updates.some((update) => !this.content.canRead(update.format))) {
      this.halt = { kind: 'failed', reason: 'unsupported-format' };
      return;
    }
    const snapshotSeq = snapshot?.seq ?? 0;
    if (this.submission?.acceptedSeq != null && snapshotSeq >= this.submission.acceptedSeq) {
      this.content.receive([], true);
      this.confirmSubmission();
    }
    this.content.load(snapshot);
    // A first load with updates counts as opened only once `receiveUpdates` applied them. If that
    // throws, there is no half-loaded content to show.
    if (!wasUnopened || updates.length === 0) this.position = { kind: 'at', seq: snapshotSeq };
    this.receiveUpdates(updates);
  }

  private receiveAccepted(knownSeq: number, seq: number, continuation: Continuation): void {
    if (this.submission != null) {
      this.submission = { ...this.submission, acceptedSeq: seq };
    }
    // Seen as an update it would be over already, so it came with a snapshot.
    if (seq <= knownSeq) {
      this.content.receive([], true);
      this.confirmSubmission();
    }
    this.receiveContinuation(knownSeq, continuation);
  }

  private receiveContinuation(knownSeq: number, continuation: Continuation): void {
    if (
      continuation.type === 'Updates' &&
      isContiguous(knownSeq, continuation.updates, continuation.headSeq)
    ) {
      this.receiveUpdates(continuation.updates);
    } else {
      this.position = { kind: 'lost' };
    }
  }

  private receiveUpdates(updates: readonly DocumentUpdate[]): void {
    const unreadable = updates.findIndex((update) => !this.content.canRead(update.format));
    const readable = unreadable === -1 ? updates : updates.slice(0, unreadable);
    const last = readable.at(-1);
    if (last != null) {
      const includesSubmission = readable.some(
        (update) => update.submissionId === this.submission?.id,
      );
      this.content.receive(readable, includesSubmission);
      this.position = { kind: 'at', seq: last.seq };
      if (includesSubmission) this.confirmSubmission();
    }
    if (unreadable !== -1) this.halt = { kind: 'failed', reason: 'unsupported-format' };
  }

  private confirmSubmission(): void {
    if (this.submission == null) return;
    this.lastConfirmedEdit = this.submission.lastEdit;
    this.submission = null;
  }

  private withdrawSubmission(reason: Rejection): void {
    if (this.submission == null || this.lastEdit <= this.submission.lastEdit) {
      this.halt = { kind: 'submission-rejected', reason };
    }
    this.submission = null;
    this.content.withdrawSubmission();
  }

  private guardContent(action: () => void): void {
    try {
      action();
    } catch (error) {
      this.halt = { kind: 'failed', reason: 'broken-content' };
      this.options.onContentError(error);
    }
  }

  private publish(): void {
    this.settleFlushes();
    const status = this.computeStatus();
    if (isSameStatus(status, this.status)) return;
    this.status = status;
    for (const listener of this.listeners) listener();
  }

  private settleFlushes(): void {
    const isOver = this.halt != null || this.activity.kind === 'disposed';
    const waiting: Flush[] = [];
    for (const flush of this.flushes) {
      const saved = flush.lastEdit <= this.lastConfirmedEdit;
      if (saved || isOver) flush.resolve(saved);
      else waiting.push(flush);
    }
    this.flushes = waiting;
  }

  private computeStatus(): SessionStatus {
    const { halt, hasUnsavedEdits } = this;
    if (this.activity.kind === 'disposed') return { kind: 'disposed' };
    if (halt != null) {
      const { reason } = halt;
      const recovery = RECOVERY[halt.kind];
      return this.position.kind === 'unopened'
        ? { kind: 'cannot-open', reason, recovery }
        : { kind: 'stopped', reason, recovery, hasUnsavedEdits };
    }
    const isFailing = this.failures > 0;
    if (this.position.kind === 'unopened') return { kind: isFailing ? 'load-failed' : 'loading' };
    if (!hasUnsavedEdits) return { kind: 'saved' };
    return { kind: isFailing ? 'retrying' : 'saving' };
  }
}
