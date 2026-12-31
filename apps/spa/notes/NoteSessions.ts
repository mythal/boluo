import type { DocumentSession } from '@boluo/document-sync';
import { insertImage, NoteContent } from '@boluo/note/content';
import {
  documentOwnerOf,
  UserDocumentSessions,
  type UserDocumentSessionsOptions,
} from '../documents/UserDocumentSessions';
import { ImageUploads, type UploadRequest } from './image-uploads';
import { hasContent } from '../documents/status';

const LIVE_PREVIEW_MAX_CHARS = 2000;

export type NoteSession = DocumentSession<NoteContent>;

interface Options extends UserDocumentSessionsOptions {
  readonly uploadImage: (spaceId: string, request: UploadRequest) => Promise<string>;
}

export class NoteSessions extends UserDocumentSessions<NoteContent> {
  readonly uploads: ImageUploads;

  constructor(options: Options) {
    super(options);
    this.uploads = new ImageUploads({
      upload: (key, request) => options.uploadImage(documentOwnerOf(key).spaceId, request),
      hold: (key, onDiscarded) => {
        const { session, release } = this.acquire(key);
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
    this.uploads.subscribe(this.updateWarning);
  }

  protected createContent(onEdit: () => void): NoteContent {
    return new NoteContent(onEdit);
  }

  readPreviewText(spaceId: string, documentId: string): string | null {
    const session = this.sessionOfCurrentUser({ spaceId, documentId });
    if (session === null || !hasContent(session.getSnapshot())) return null;
    return session.content.ytext.toJSON().slice(0, LIVE_PREVIEW_MAX_CHARS);
  }

  subscribePreviewText(spaceId: string, documentId: string, listener: () => void): () => void {
    const session = this.sessionOfCurrentUser({ spaceId, documentId });
    if (session === null) return () => {};
    const unsubscribeSession = session.subscribe(listener);
    const { ytext } = session.content;
    ytext.observe(listener);
    return () => {
      unsubscribeSession();
      ytext.unobserve(listener);
    };
  }

  /** Drops what is not saved, including images on their way. */
  override discard(noteKey: string): void {
    this.uploads.cancelNotes((key) => key === noteKey);
    super.discard(noteKey);
  }

  override discardAll(): void {
    super.discardAll();
    this.uploads.cancelNotes(() => true);
  }

  override get hasUnsaved(): boolean {
    return this.uploads.isUploading || super.hasUnsaved;
  }
}
