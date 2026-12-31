import { type DocumentSnapshot, type DocumentUpdate } from './protocol';

export interface Submission {
  readonly format: number;
  readonly payload: Uint8Array;
}

/**
 * A document's content, seen as three layers: what the server has confirmed, then at most one
 * submission, then pending edits. Users see all three.
 *
 * Content where order matters takes the upper layers back, changes the confirmed layer, and
 * replays them. Content that merges in any order can apply everything directly.
 */
export interface DocumentContent {
  canRead(format: number): boolean;

  /**
   * The confirmed layer now includes this snapshot; `null` stands for an empty document. Merging
   * content may keep what it had, so a server restored from a backup is not handled.
   *
   * If the snapshot covers the submission, `receive([], true)` comes first, so that only the
   * pending edits are left to replay.
   */
  load(snapshot: DocumentSnapshot | null): void;

  /**
   * The confirmed layer advanced by these updates, in this order. With `includesSubmission` it now
   * has the submission, as one of the updates or since the last `load`, so the submission is over.
   */
  receive(updates: readonly DocumentUpdate[], includesSubmission: boolean): void;

  /** Turns all pending edits into one atomic submission. Returns `null` if they cancel out. */
  takeSubmission(): Submission | null;

  /** The server will never have the submission: put it back in front of the pending edits. */
  withdrawSubmission(): void;
}
