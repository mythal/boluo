import type { DocumentSession } from '@boluo/document-sync';
import type { GridMapSnapshot, WritableGridMapStore } from '@boluo/grid-map';
import { type GridMapConflictNotice, GridMapDocumentContent } from '@boluo/grid-map/content';
import { UserDocumentSessions } from '../documents/UserDocumentSessions';

export type GridMapSession = DocumentSession<GridMapDocumentContent>;

export interface GridMapView extends GridMapSnapshot {
  readonly conflict: GridMapConflictNotice | null;
}

const mergeConflict = (
  prev: GridMapConflictNotice | null,
  next: GridMapConflictNotice,
): GridMapConflictNotice =>
  prev == null
    ? next
    : {
        croppedPendingCells: prev.croppedPendingCells + next.croppedPendingCells,
        droppedPendingResize: prev.droppedPendingResize || next.droppedPendingResize,
        overwrittenCells: prev.overwrittenCells + next.overwrittenCells,
        discardedByRemoteReset: prev.discardedByRemoteReset || next.discardedByRemoteReset,
      };

class ViewStore {
  snapshot: GridMapSnapshot;
  view: GridMapView;
  readonly #snapshotListeners = new Set<() => void>();
  readonly #viewListeners = new Set<() => void>();

  constructor({ map, history, isLocked }: GridMapDocumentContent) {
    this.snapshot = { map, history, isLocked };
    this.view = { map, history, isLocked, conflict: null };
  }

  updateSnapshot(next: GridMapSnapshot): void {
    if (
      next.map === this.snapshot.map &&
      next.history === this.snapshot.history &&
      next.isLocked === this.snapshot.isLocked
    ) {
      return;
    }
    this.snapshot = next;
    this.view = { ...this.view, ...next };
    for (const listener of this.#snapshotListeners) listener();
    for (const listener of this.#viewListeners) listener();
  }

  updateConflict(conflict: GridMapConflictNotice | null): void {
    if (conflict === this.view.conflict) return;
    this.view = { ...this.view, conflict };
    for (const listener of this.#viewListeners) listener();
  }

  subscribeSnapshot(listener: () => void): () => void {
    this.#snapshotListeners.add(listener);
    return () => {
      this.#snapshotListeners.delete(listener);
    };
  }

  subscribeView(listener: () => void): () => void {
    this.#viewListeners.add(listener);
    return () => {
      this.#viewListeners.delete(listener);
    };
  }
}

export class GridMapSessions extends UserDocumentSessions<GridMapDocumentContent> {
  readonly #views = new WeakMap<GridMapDocumentContent, ViewStore>();
  readonly #stores = new WeakMap<GridMapSession, WritableGridMapStore>();

  protected createContent(onEdit: () => void): GridMapDocumentContent {
    const content = new GridMapDocumentContent(onEdit, {
      onConflict: (notice) => store.updateConflict(mergeConflict(store.view.conflict, notice)),
      onChange: () => {
        const { map, history, isLocked } = content;
        store.updateSnapshot({ map, history, isLocked });
      },
    });
    const store = new ViewStore(content);
    this.#views.set(content, store);
    return content;
  }

  #storeOf({ content }: GridMapSession): ViewStore {
    const store = this.#views.get(content);
    if (store == null) throw new Error('The session belongs to another host');
    return store;
  }

  storeOf(session: GridMapSession): WritableGridMapStore {
    const existing = this.#stores.get(session);
    if (existing != null) return existing;
    const viewStore = this.#storeOf(session);
    const store: WritableGridMapStore = {
      writable: true,
      getSnapshot: () => viewStore.snapshot,
      subscribe: (listener) => viewStore.subscribeSnapshot(listener),
      execute: (base, command) => {
        if (base !== session.content.map) return null;
        return session.content.executeCommand(command);
      },
      undo: (isAllowed) => session.content.undo(isAllowed),
      redo: (isAllowed) => session.content.redo(isAllowed),
      resize: (width, height, anchor) => session.content.resize(width, height, anchor),
      appendLog: (entry, immediate) => {
        session.content.appendLog(entry);
        if (immediate) void session.flush();
      },
    };
    this.#stores.set(session, store);
    return store;
  }

  getView(session: GridMapSession): GridMapView {
    return this.#storeOf(session).view;
  }

  subscribeView(session: GridMapSession, listener: () => void): () => void {
    return this.#storeOf(session).subscribeView(listener);
  }

  dismissConflict(session: GridMapSession): void {
    this.#storeOf(session).updateConflict(null);
  }
}
