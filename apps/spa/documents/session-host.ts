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
  readPreviewText?(spaceId: string, documentId: string): string | null;
  subscribePreviewText?(spaceId: string, documentId: string, listener: () => void): () => void;
  readonly hasUnsaved: boolean;
  /** Resolves to whether nothing is left to lose. It does not wait long. */
  saveAll(): Promise<boolean>;
  discardAll(): void;
}

export type DocumentSessionFacade = Required<DocumentSessionHost>;

const hosts = new Map<string, DocumentSessionHost>();
let currentUser: SessionUser;

const aggregateHost: DocumentSessionFacade = {
  receive: (spaceId, event) => {
    for (const host of hosts.values()) host.receive(spaceId, event);
  },
  setUser: (user) => {
    for (const host of hosts.values()) host.setUser(user);
  },
  readPreviewText: (spaceId, documentId) => {
    for (const host of hosts.values()) {
      const text = host.readPreviewText?.(spaceId, documentId) ?? null;
      if (text !== null) return text;
    }
    return null;
  },
  subscribePreviewText: (spaceId, documentId, listener) => {
    const unsubscribes: (() => void)[] = [];
    for (const host of hosts.values()) {
      if (host.subscribePreviewText != null) {
        unsubscribes.push(host.subscribePreviewText(spaceId, documentId, listener));
      }
    }
    return () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
  },
  get hasUnsaved() {
    for (const host of hosts.values()) {
      if (host.hasUnsaved) return true;
    }
    return false;
  },
  saveAll: async () => {
    const results = await Promise.all(Array.from(hosts.values(), (host) => host.saveAll()));
    return results.every(Boolean);
  },
  discardAll: () => {
    for (const host of hosts.values()) host.discardAll();
  },
};

export const documentSessionHost = (): DocumentSessionFacade | null =>
  hosts.size === 0 ? null : aggregateHost;

export const registerDocumentSessionHost = (key: string, installed: DocumentSessionHost): void => {
  hosts.set(key, installed);
  installed.setUser(currentUser);
};

/** A change of the user discards the open sessions, so that nobody saves the edits of another. */
export const setSessionUser = (user: SessionUser): void => {
  currentUser = user;
  aggregateHost.setUser(user);
};

/** Without a user, documents that are still shown cannot open again after they are discarded. */
export const endDocumentSessions = (): void => {
  setSessionUser(undefined);
  aggregateHost.discardAll();
};
