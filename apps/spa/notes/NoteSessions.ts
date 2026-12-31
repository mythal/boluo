import {
  DocumentSession,
  DocumentSessions,
  type DocumentTransport,
  type SessionLease,
} from '@boluo/document-sync';
import { insertImage, NoteContent } from '@boluo/note/content';
import { timeout } from '@boluo/utils/async';
import { v4 as uuidv4 } from 'uuid';
import type { DocumentEvent, DocumentSessionHost, SessionUser } from '../documents/session-host';
import { type DocumentRef, ownTransport } from '../documents/transport';
import { ImageUploads, type UploadRequest } from './image-uploads';
import { hasText } from './status';

/** Logging out waits this long for the last edits. */
const SAVE_ALL_TIMEOUT_MS = 3000;
const LIVE_PREVIEW_MAX_CHARS = 2000;

export type NoteSession = DocumentSession<NoteContent>;

interface NoteOwner extends DocumentRef {
  readonly user: string | null;
}

/** Names the note as one user sees it. */
export const noteKeyOf = ({ user, spaceId, documentId }: NoteOwner): string =>
  `${user ?? ''}/${spaceId}/${documentId}`;

const ownerOf = (key: string): NoteOwner => {
  const [user, spaceId, documentId] = key.split('/') as [string, string, string];
  return { user: user === '' ? null : user, spaceId, documentId };
};

interface Options {
  readonly makeTransport: (ref: DocumentRef) => DocumentTransport;
  readonly uploadImage: (spaceId: string, request: UploadRequest) => Promise<string>;
  readonly onContentError: (error: unknown) => void;
  /** Told after each change. */
  readonly warnBeforeUnload: (isNeeded: boolean) => void;
}

/**
 * All open notes and the images on their way into them. A session belongs to the user who opened
 * it and sends nothing while someone else is logged in. Changing the logged-in user discards the
 * previous user's sessions and pending uploads so no text stays behind.
 */
export class NoteSessions implements DocumentSessionHost {
  #user: SessionUser = undefined;
  #lastResolvedUser: string | null | undefined = undefined;
  readonly #sessions: DocumentSessions<NoteContent>;
  readonly uploads: ImageUploads;

  constructor(options: Options) {
    const updateWarning = () => options.warnBeforeUnload(this.hasUnsaved);
    this.#sessions = new DocumentSessions((key) => {
      const { user, ...ref } = ownerOf(key);
      const session: NoteSession = new DocumentSession({
        transport: ownTransport(options.makeTransport(ref), () => user === this.#user),
        createContent: (onEdit) => new NoteContent(onEdit),
        createSubmissionId: uuidv4,
        onContentError: options.onContentError,
      });
      session.subscribe(updateWarning);
      return session;
    });
    this.uploads = new ImageUploads({
      upload: (key, request) => options.uploadImage(ownerOf(key).spaceId, request),
      hold: (key, onDiscarded) => {
        const { session, release } = this.#sessions.acquire(key);
        const unsubscribe = session.subscribe(() => {
          if (session.getSnapshot().kind === 'disposed') onDiscarded();
        });
        return {
          insertImage: (position, image) => insertImage(session.content.ytext, position, image),
          release: () => {
            unsubscribe();
            release();
          },
        };
      },
    });
    this.uploads.subscribe(updateWarning);
  }

  acquire(noteKey: string): SessionLease<NoteContent> {
    return this.#sessions.acquire(noteKey);
  }

  find(noteKey: string): NoteSession | null {
    return this.#sessions.find(noteKey);
  }

  readPreviewText(spaceId: string, documentId: string): string | null {
    const session = this.#sessionOfCurrentUser({ spaceId, documentId });
    if (session === null || !hasText(session.getSnapshot())) return null;
    return session.content.ytext.toJSON().slice(0, LIVE_PREVIEW_MAX_CHARS);
  }

  subscribePreviewText(spaceId: string, documentId: string, listener: () => void): () => void {
    const session = this.#sessionOfCurrentUser({ spaceId, documentId });
    if (session === null) return () => {};
    const unsubscribeSession = session.subscribe(listener);
    const { ytext } = session.content;
    ytext.observe(listener);
    return () => {
      unsubscribeSession();
      ytext.unobserve(listener);
    };
  }

  #sessionOfCurrentUser(ref: DocumentRef): NoteSession | null {
    if (this.#user === undefined) return null;
    return this.#sessions.find(noteKeyOf({ user: this.#user, ...ref }));
  }

  /** Drops what is not saved, including images on their way. */
  discard(noteKey: string): void {
    this.uploads.cancelNotes((key) => key === noteKey);
    this.#sessions.discard(noteKey);
  }

  /** For when announcements may have been missed. */
  poll(): void {
    this.#sessions.pollAll();
  }

  /** For when the network may be back. Failing requests do not wait for their next attempt. */
  refresh(): void {
    this.#sessions.pokeAll();
  }

  /** For when permissions may have changed unnoticed. Stopped sessions try again. */
  reconnected(): void {
    this.#sessions.resumeAll();
  }

  receive(spaceId: string, event: DocumentEvent): void {
    const session = this.#sessionOfCurrentUser({ spaceId, documentId: event.documentId });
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
    await Promise.race([this.#sessions.flushAll(), timeout(SAVE_ALL_TIMEOUT_MS)]);
    return !this.hasUnsaved;
  }

  discardAll(): void {
    this.#sessions.discardAll();
    this.uploads.cancelNotes(() => true);
  }

  get hasUnsaved(): boolean {
    return this.uploads.isUploading || this.#sessions.hasUnsavedEdits;
  }
}
