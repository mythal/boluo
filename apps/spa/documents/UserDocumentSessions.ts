import {
  type DocumentContent,
  DocumentSession,
  DocumentSessions,
  type DocumentTransport,
  type SessionLease,
} from '@boluo/document-sync';
import { timeout } from '@boluo/utils/async';
import { v4 as uuidv4 } from 'uuid';
import type { DocumentEvent, DocumentSessionHost, SessionUser } from './session-host';
import { type DocumentRef, ownTransport } from './transport';

const LOGOUT_SAVE_TIMEOUT_MS = 3000;

interface DocumentOwner extends DocumentRef {
  readonly user: string | null;
}

export const documentKeyOf = ({ user, spaceId, documentId }: DocumentOwner): string =>
  `${user ?? ''}/${spaceId}/${documentId}`;

export const documentOwnerOf = (key: string): DocumentOwner => {
  const [user, spaceId, documentId] = key.split('/') as [string, string, string];
  return { user: user === '' ? null : user, spaceId, documentId };
};

export interface UserDocumentSessionsOptions {
  readonly makeTransport: (ref: DocumentRef) => DocumentTransport;
  readonly onContentError: (error: unknown) => void;
  readonly setUnloadWarning: (isNeeded: boolean) => void;
}

/**
 * A session belongs to the user who opened it: it sends nothing while someone else is logged in,
 * and is discarded once they are.
 */
export abstract class UserDocumentSessions<
  Content extends DocumentContent,
> implements DocumentSessionHost {
  #user: SessionUser = undefined;
  #lastResolvedUser: string | null | undefined = undefined;
  readonly #sessions: DocumentSessions<Content>;
  protected readonly updateWarning: () => void;

  constructor(options: UserDocumentSessionsOptions) {
    this.updateWarning = () => options.setUnloadWarning(this.hasUnsaved);
    this.#sessions = new DocumentSessions((key) => {
      const { user, ...ref } = documentOwnerOf(key);
      const session = new DocumentSession<Content>({
        transport: ownTransport(options.makeTransport(ref), () => user === this.#user),
        createContent: (onEdit) => this.createContent(onEdit),
        createSubmissionId: uuidv4,
        onContentError: options.onContentError,
      });
      session.subscribe(this.updateWarning);
      return session;
    });
  }

  protected abstract createContent(onEdit: () => void): Content;

  acquire(key: string): SessionLease<Content> {
    return this.#sessions.acquire(key);
  }

  find(key: string): DocumentSession<Content> | null {
    return this.#sessions.find(key);
  }

  protected sessionOfCurrentUser(ref: DocumentRef): DocumentSession<Content> | null {
    if (this.#user === undefined) return null;
    return this.#sessions.find(documentKeyOf({ user: this.#user, ...ref }));
  }

  discard(key: string): void {
    this.#sessions.discard(key);
  }

  poll(): void {
    this.#sessions.pollAll();
  }

  retryNow(): void {
    this.#sessions.pokeAll();
  }

  resumeStopped(): void {
    this.#sessions.resumeAll();
  }

  receive(spaceId: string, event: DocumentEvent): void {
    const session = this.sessionOfCurrentUser({ spaceId, documentId: event.documentId });
    if (event.type === 'DOCUMENT_UPDATED') session?.hint(event.seq);
    else session?.resume();
  }

  setUser(user: SessionUser): void {
    if (user === this.#user) return;
    this.#user = user;
    if (user === undefined) return;
    if (this.#lastResolvedUser !== undefined && this.#lastResolvedUser !== user) {
      this.discardAll();
    }
    this.#lastResolvedUser = user;
    this.#sessions.resumeAll();
  }

  async saveAll(): Promise<boolean> {
    await Promise.race([this.#sessions.flushAll(), timeout(LOGOUT_SAVE_TIMEOUT_MS)]);
    return !this.hasUnsaved;
  }

  discardAll(): void {
    this.#sessions.discardAll();
  }

  get hasUnsaved(): boolean {
    return this.#sessions.hasUnsavedEdits;
  }
}
