import type {
  ComposeBackupWorkerRequest,
  ComposeBackupWorkerResponse,
  ComposeDraftEntry,
} from './compose-backup.worker.types';
import {
  isDraftOfSentMessage,
  normalizeDraftText,
  shouldMergeDraft,
} from './compose-backup.drafts';

const worker = self as unknown as Worker;

const DB_NAME = 'compose-backup';
const STORE_NAME = 'drafts';
const DB_VERSION = 1;
const MAX_DRAFT_COUNT = 20;
const MIN_DRAFT_LENGTH = 3;

let dbPromise: Promise<IDBDatabase> | null = null;
let currentDb: IDBDatabase | null = null;

const invalidateDb = (db?: IDBDatabase): void => {
  if (db !== undefined && currentDb !== db) return;
  currentDb = null;
  dbPromise = null;
};

const reportError = (
  operation: Extract<ComposeBackupWorkerResponse, { type: 'error' }>['operation'],
  error: unknown,
): void => {
  worker.postMessage({
    type: 'error',
    operation,
    message: error instanceof Error ? error.message : String(error),
  } satisfies ComposeBackupWorkerResponse);
};

const openDb = (): Promise<IDBDatabase> => {
  if (dbPromise) return dbPromise;

  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      currentDb = db;
      db.onclose = () => invalidateDb(db);
      db.onversionchange = () => {
        db.close();
        invalidateDb(db);
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('Failed to open compose backup db'));
  });

  dbPromise = promise;
  void promise.catch(() => {
    if (dbPromise === promise) {
      dbPromise = null;
    }
  });
  return dbPromise;
};

const isConnectionClosingError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes('database connection is closing') ||
    (typeof DOMException !== 'undefined' &&
      error instanceof DOMException &&
      error.name === 'InvalidStateError')
  );
};

const withDbRetry = async <T>(operation: (db: IDBDatabase) => Promise<T>): Promise<T> => {
  const db = await openDb();
  try {
    return await operation(db);
  } catch (error) {
    if (!isConnectionClosingError(error)) throw error;
    invalidateDb(db);
    return await operation(await openDb());
  }
};

const readDrafts = async (channelId: string): Promise<ComposeDraftEntry[]> => {
  return withDbRetry(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const request = store.get(channelId);
        request.onsuccess = () => {
          const result = request.result as ComposeDraftEntry[] | undefined;
          resolve(result ?? []);
        };
        request.onerror = () => reject(request.error ?? new Error('Failed to read drafts'));
      }),
  );
};

const writeDrafts = async (channelId: string, drafts: ComposeDraftEntry[]): Promise<void> => {
  return withDbRetry(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const request =
          drafts.length === 0 ? store.delete(channelId) : store.put(drafts, channelId);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error ?? new Error('Failed to write drafts'));
      }),
  );
};

const makeDraftId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
};

const draftNormalizedCache = new Map<string, string>();

const normalizedTextOf = (draft: ComposeDraftEntry): string => {
  const normalized = draftNormalizedCache.get(draft.id) ?? normalizeDraftText(draft.text);
  draftNormalizedCache.set(draft.id, normalized);
  return normalized;
};

const saveDraft = async (channelId: string, previewId: string, text: string): Promise<void> => {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < MIN_DRAFT_LENGTH) return;
  let drafts: ComposeDraftEntry[];
  try {
    drafts = await readDrafts(channelId);
  } catch (error) {
    reportError('load', error);
    return;
  }
  const now = Date.now();
  const normalizedIncoming = normalizeDraftText(trimmed);
  if (!normalizedIncoming) return;
  const existingIndex = drafts.findIndex((draft) =>
    shouldMergeDraft(normalizedTextOf(draft), normalizedIncoming),
  );
  if (existingIndex >= 0) {
    const existing = drafts[existingIndex];
    if (existing) {
      drafts[existingIndex] = { ...existing, previewId, text, updatedAt: now };
    }
  } else {
    drafts.push({
      id: makeDraftId(),
      channelId,
      previewId,
      text,
      createdAt: now,
      updatedAt: now,
    });
  }
  const previousDraftCount = drafts.length;
  drafts = drafts
    .filter((draft) => draft.text.trim().length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_DRAFT_COUNT);
  try {
    await writeDrafts(channelId, drafts);
  } catch (error) {
    reportError('persist', error);
    return;
  }
  const response: ComposeBackupWorkerResponse = { type: 'updated', channelId };
  worker.postMessage(response);

  // Remove from cache if deleted
  if (drafts.length < previousDraftCount) {
    draftNormalizedCache.forEach((_, key) => {
      if (!drafts.find((draft) => draft.id === key)) {
        draftNormalizedCache.delete(key);
      }
    });
  }
};

const discardSentDrafts = async (
  channelId: string,
  previewId: string,
  text: string,
): Promise<void> => {
  const sent = { previewId, normalizedText: normalizeDraftText(text) };
  let drafts: ComposeDraftEntry[];
  try {
    drafts = await readDrafts(channelId);
  } catch (error) {
    reportError('load', error);
    return;
  }
  const discarded = drafts.filter((draft) =>
    isDraftOfSentMessage(
      { previewId: draft.previewId, normalizedText: normalizedTextOf(draft) },
      sent,
    ),
  );
  if (discarded.length === 0) return;
  try {
    await writeDrafts(
      channelId,
      drafts.filter((draft) => !discarded.includes(draft)),
    );
  } catch (error) {
    reportError('persist', error);
    return;
  }
  discarded.forEach((draft) => draftNormalizedCache.delete(draft.id));
  worker.postMessage({ type: 'updated', channelId } satisfies ComposeBackupWorkerResponse);
};

const listDrafts = async (
  channelId: string,
  requestId: number,
): Promise<ComposeBackupWorkerResponse> => {
  try {
    const drafts = await readDrafts(channelId);
    return { type: 'listResult', channelId, requestId, drafts };
  } catch (error) {
    reportError('list', error);
    return { type: 'listResult', channelId, requestId, drafts: [] };
  }
};

// Saving and discarding read the drafts before writing them back, so they must not overlap.
let lastWrite: Promise<void> = Promise.resolve();
const enqueueWrite = (write: () => Promise<void>): void => {
  lastWrite = lastWrite.then(write, write);
};

worker.addEventListener('message', (event: MessageEvent<ComposeBackupWorkerRequest>) => {
  const { data } = event;
  if (data.type === 'save') {
    enqueueWrite(() => saveDraft(data.channelId, data.previewId, data.text));
    return;
  }
  if (data.type === 'discardSent') {
    enqueueWrite(() => discardSentDrafts(data.channelId, data.previewId, data.text));
    return;
  }
  if (data.type === 'list') {
    void listDrafts(data.channelId, data.requestId).then((message) => worker.postMessage(message));
  }
});
