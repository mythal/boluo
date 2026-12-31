import type {
  DocumentContent,
  DocumentSnapshot,
  DocumentUpdate,
  Submission,
} from '@boluo/document-sync';
import * as Y from 'yjs';
import { MAX_UPDATE_BYTES } from '@boluo/document-sync';

const NOTE_FORMAT = 1;
/** The server reads the text under this name. */
const TEXT_NAME = 'content';

const FROM_SERVER = Symbol('from server');

/** Merging takes quadratic time, so many small updates are merged a few at a time. */
const MERGE_AFTER = 200;

const applyFromServer = (doc: Y.Doc, updates: readonly Uint8Array[]): void =>
  doc.transact(() => {
    for (const update of updates) Y.applyUpdate(doc, update, FROM_SERVER);
  }, FROM_SERVER);

/**
 * Encodes the same edits again, without text that was typed and deleted since. The copy of the
 * document is needed because an undo manager keeps deleted text in the original.
 */
const reencode = (doc: Y.Doc, update: Uint8Array): Uint8Array => {
  const known = Y.decodeStateVector(Y.encodeStateVector(doc));
  for (const [client, clock] of Y.parseUpdateMeta(update).from) known.set(client, clock);
  const copy = new Y.Doc();
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
  return Y.encodeStateAsUpdate(copy, Y.encodeStateVector(known));
};

export const canReadNote = (format: number): boolean => format === NOTE_FORMAT;

/** The text of a note. Edit `ytext` directly, in transactions with any origin. */
export class NoteContent implements DocumentContent {
  readonly #doc = new Y.Doc();
  readonly ytext = this.#doc.getText(TEXT_NAME);
  #submitted: Uint8Array | null = null;
  #pending: Uint8Array[] = [];
  #wasWithdrawn = false;

  constructor(onEdit: () => void) {
    this.#doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === FROM_SERVER) return;
      this.#pending.push(update);
      if (this.#pending.length >= MERGE_AFTER) this.#pending = [Y.mergeUpdates(this.#pending)];
      onEdit();
    });
  }

  canRead(format: number): boolean {
    return canReadNote(format);
  }

  load(snapshot: DocumentSnapshot | null): void {
    if (snapshot !== null) applyFromServer(this.#doc, [snapshot.state]);
  }

  receive(updates: readonly DocumentUpdate[], includesSubmission: boolean): void {
    if (includesSubmission) this.#submitted = null;
    applyFromServer(
      this.#doc,
      updates.map(({ payload }) => payload),
    );
  }

  takeSubmission(): Submission | null {
    if (this.#pending.length === 0) return null;
    const merged = Y.mergeUpdates(this.#pending);
    const payload =
      this.#wasWithdrawn || merged.length > MAX_UPDATE_BYTES ? reencode(this.#doc, merged) : merged;
    this.#submitted = payload;
    this.#pending = [];
    this.#wasWithdrawn = false;
    return { format: NOTE_FORMAT, payload };
  }

  withdrawSubmission(): void {
    if (this.#submitted === null) return;
    this.#pending.unshift(this.#submitted);
    this.#submitted = null;
    this.#wasWithdrawn = true;
  }
}

/** Creates a standalone `Y.Text` with initial text, for unsaved local editing. */
export const createLocalNoteText = (initialText = ''): Y.Text => {
  const ytext = new Y.Doc().getText(TEXT_NAME);
  if (initialText !== '') ytext.insert(0, initialText);
  return ytext;
};

/** Reads the text of a snapshot, such as an old version. */
export const readNoteText = (state: Uint8Array): string => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  return doc.getText(TEXT_NAME).toJSON();
};
