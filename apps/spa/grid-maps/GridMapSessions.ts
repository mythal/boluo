import type { DocumentSession } from '@boluo/document-sync';
import { type GridMap, type History } from '@boluo/grid-map';
import { type GridMapConflictNotice, GridMapDocumentContent } from '@boluo/grid-map/content';
import { UserDocumentSessions } from '../documents/UserDocumentSessions';

export type GridMapSession = DocumentSession<GridMapDocumentContent>;

export interface GridMapView {
  readonly map: GridMap;
  readonly history: History;
  readonly isLocked: boolean;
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
  view: GridMapView;
  readonly #listeners = new Set<() => void>();

  constructor({ map, history, isLocked }: GridMapDocumentContent) {
    this.view = { map, history, isLocked, conflict: null };
  }

  update(changed: Partial<GridMapView>): void {
    const next = { ...this.view, ...changed };
    const keys = Object.keys(next) as (keyof GridMapView)[];
    if (keys.every((key) => next[key] === this.view[key])) return;
    this.view = next;
    for (const listener of this.#listeners) listener();
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }
}

export class GridMapSessions extends UserDocumentSessions<GridMapDocumentContent> {
  readonly #views = new WeakMap<GridMapDocumentContent, ViewStore>();

  protected createContent(onEdit: () => void): GridMapDocumentContent {
    const content = new GridMapDocumentContent(onEdit, {
      onConflict: (notice) =>
        store.update({ conflict: mergeConflict(store.view.conflict, notice) }),
      onChange: () => {
        const { map, history, isLocked } = content;
        store.update({ map, history, isLocked });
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

  getView(session: GridMapSession): GridMapView {
    return this.#storeOf(session).view;
  }

  subscribeView(session: GridMapSession, listener: () => void): () => void {
    return this.#storeOf(session).subscribe(listener);
  }

  dismissConflict(session: GridMapSession): void {
    this.#storeOf(session).update({ conflict: null });
  }
}
