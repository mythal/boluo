import type { UpdateBody } from '@boluo/api';

export type DocumentEvent = Extract<
  UpdateBody,
  { type: 'DOCUMENT_CHANGED' } | { type: 'DOCUMENT_UPDATED' }
>;

export const isDocumentEvent = (body: UpdateBody): body is DocumentEvent =>
  body.type === 'DOCUMENT_CHANGED' || body.type === 'DOCUMENT_UPDATED';

/** `undefined` while it is not known who is logged in. */
export type SessionUser = string | null | undefined;

/**
 * What the rest of the app tells the sessions of open documents. They load together with the first
 * document, so that their code stays out of the main bundle. Before that there is no one to tell.
 */
export interface DocumentSessionHost {
  receive(spaceId: string, event: DocumentEvent): void;
  setUser(user: SessionUser): void;
  /** The beginning of the text. Null unless the document is open. */
  readPreviewText(spaceId: string, documentId: string): string | null;
  subscribePreviewText(spaceId: string, documentId: string, listener: () => void): () => void;
  readonly hasUnsaved: boolean;
  /** Resolves to whether nothing is left to lose. It does not wait long. */
  saveAll(): Promise<boolean>;
  discardAll(): void;
}

let host: DocumentSessionHost | null = null;
let currentUser: SessionUser;

export const documentSessionHost = (): DocumentSessionHost | null => host;

export const installDocumentSessionHost = (installed: DocumentSessionHost): void => {
  host = installed;
  host.setUser(currentUser);
};

/** A change of the user discards the open sessions, so that nobody saves the edits of another. */
export const setSessionUser = (user: SessionUser): void => {
  currentUser = user;
  host?.setUser(user);
};

/** After logging out. Notes that are still shown cannot open again until the next user is known. */
export const endDocumentSessions = (): void => {
  setSessionUser(undefined);
  host?.discardAll();
};
