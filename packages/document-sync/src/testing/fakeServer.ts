import {
  type AppendRequest,
  type AppendResult,
  type Continuation,
  type DocumentSnapshot,
  type DocumentUpdate,
  type OpenedDocument,
  type Outcome,
  type Refusal,
} from '../protocol';

const FORMAT = 1;

/** Builds the state of a new snapshot from the previous one and the updates after it. */
export type Compact = (state: Uint8Array | null, payloads: readonly Uint8Array[]) => Uint8Array;

export class FakeServer {
  headSeq = 0;
  layoutSeq = 0;
  snapshot: DocumentSnapshot | null = null;
  /** What is left after pruning. */
  updates: readonly DocumentUpdate[] = [];
  /** Every payload ever stored, which a real server does not keep. */
  readonly history: Uint8Array[] = [];
  isDown = false;
  maxPayloadBytes = Infinity;
  readRefusal: Refusal | null = null;
  appendRefusal: Refusal | null = null;
  onAppended: (seq: number) => void = () => {};
  private readonly seqBySubmission = new Map<string, number>();

  constructor(private readonly compact: Compact) {}

  open(): Outcome<OpenedDocument> {
    if (this.readRefusal != null) return { kind: 'refused', reason: this.readRefusal };
    const { snapshot, headSeq } = this;
    const updates = this.after(snapshot?.seq ?? 0);
    return { kind: 'ok', value: { snapshot, updates, headSeq, layoutSeq: this.layoutSeq } };
  }

  append(request: AppendRequest): Outcome<AppendResult> {
    if (this.appendRefusal != null) return { kind: 'refused', reason: this.appendRefusal };
    let seq = this.seqBySubmission.get(request.submissionId);
    if (seq == null) {
      if (request.payload.length > this.maxPayloadBytes) {
        return { kind: 'ok', value: { type: 'Rejected', reason: 'too-large' } };
      }
      if (request.precondition.type === 'AtSeq' && request.precondition.baseSeq !== this.headSeq) {
        return {
          kind: 'ok',
          value: { type: 'Stale', continuation: this.continueFrom(request.knownSeq) },
        };
      }
      seq = this.store(request);
    }
    const continuation = this.continueFrom(request.knownSeq);
    return { kind: 'ok', value: { type: 'Accepted', seq, continuation } };
  }

  updatesAfter(afterSeq: number): Outcome<Continuation> {
    if (this.readRefusal != null) return { kind: 'refused', reason: this.readRefusal };
    return { kind: 'ok', value: this.continueFrom(afterSeq) };
  }

  store({
    submissionId,
    format,
    payload,
  }: Pick<AppendRequest, 'submissionId' | 'format' | 'payload'>): number {
    const seq = ++this.headSeq;
    this.updates = [...this.updates, { seq, submissionId, authorId: null, format, payload }];
    this.history.push(payload);
    this.seqBySubmission.set(submissionId, seq);
    this.onAppended(seq);
    return seq;
  }

  takeSnapshot(): void {
    if (this.headSeq === (this.snapshot?.seq ?? 0)) return;
    const payloads = this.after(this.snapshot?.seq ?? 0).map((update) => update.payload);
    const state = this.compact(this.snapshot?.state ?? null, payloads);
    this.snapshot = { seq: this.headSeq, format: FORMAT, state };
  }

  /** Submission ids survive, since a real server prunes only long after clients stop retrying. */
  prune(): void {
    this.updates = this.after(this.snapshot?.seq ?? 0);
  }

  private continueFrom(afterSeq: number): Continuation {
    const updates = this.after(afterSeq);
    if (afterSeq + updates.length !== this.headSeq) return { type: 'Reset' };
    return { type: 'Updates', updates, headSeq: this.headSeq };
  }

  private after(seq: number): readonly DocumentUpdate[] {
    return this.updates.filter((update) => update.seq > seq);
  }
}
