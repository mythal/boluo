import { type DocumentContent } from './content';
import { type DocumentSession } from './session';

export interface SessionLease<Content extends DocumentContent> {
  readonly session: DocumentSession<Content>;
  /** Calling it again does nothing. */
  readonly release: () => void;
}

interface Entry<Content extends DocumentContent> {
  readonly session: DocumentSession<Content>;
  holders: number;
}

/**
 * Shares one session per document. A session that nobody holds is kept while it has unsaved
 * edits, even after it stopped, so that they can still be saved or copied.
 */
export class DocumentSessions<Content extends DocumentContent = DocumentContent> {
  private readonly entries = new Map<string, Entry<Content>>();

  constructor(private readonly createSession: (documentId: string) => DocumentSession<Content>) {}

  get hasUnsavedEdits(): boolean {
    return [...this.entries.values()].some(({ session }) => session.hasUnsavedEdits);
  }

  find(documentId: string): DocumentSession<Content> | null {
    return this.entries.get(documentId)?.session ?? null;
  }

  pollAll(): void {
    for (const { session } of this.entries.values()) session.poll();
  }

  pokeAll(): void {
    for (const { session } of this.entries.values()) session.poke();
  }

  /** After what the server announced or decides may have changed unnoticed. */
  resumeAll(): void {
    for (const { session } of this.entries.values()) {
      session.resume();
      session.poke();
    }
  }

  /** Settles when each session either saved its edits or stopped. */
  async flushAll(): Promise<void> {
    await Promise.all([...this.entries.values()].map(({ session }) => session.flush()));
  }

  discardAll(): void {
    for (const documentId of [...this.entries.keys()]) this.discard(documentId);
  }

  acquire(documentId: string): SessionLease<Content> {
    const entry = this.entries.get(documentId) ?? this.add(documentId);
    entry.holders += 1;
    let isHeld = true;
    return {
      session: entry.session,
      release: () => {
        if (!isHeld) return;
        isHeld = false;
        entry.holders -= 1;
        if (entry.holders > 0) return;
        void entry.session.flush();
        // React may release and acquire again within one commit.
        queueMicrotask(() => this.removeIfUnneeded(documentId, entry));
      },
    };
  }

  /**
   * Drops the document's session with its unsaved edits, or after it failed. Its status becomes
   * `disposed`, which tells holders to acquire again; their old leases no longer matter.
   */
  discard(documentId: string): void {
    const entry = this.entries.get(documentId);
    if (entry != null) this.remove(documentId, entry);
  }

  private add(documentId: string): Entry<Content> {
    const entry: Entry<Content> = { session: this.createSession(documentId), holders: 0 };
    this.entries.set(documentId, entry);
    entry.session.subscribe(() => this.removeIfUnneeded(documentId, entry));
    return entry;
  }

  private removeIfUnneeded(documentId: string, entry: Entry<Content>): void {
    if (entry.holders > 0 || entry.session.hasUnsavedEdits) return;
    if (this.entries.get(documentId) !== entry) return;
    this.remove(documentId, entry);
  }

  /** Listeners may acquire again at once, so the entry has to be gone first. */
  private remove(documentId: string, entry: Entry<Content>): void {
    this.entries.delete(documentId);
    entry.session.dispose();
  }
}
