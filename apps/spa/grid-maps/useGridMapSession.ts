import type { GridMapDocumentContent } from '@boluo/grid-map/content';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { type HeldSession, holdSession, observeSession } from '../documents/held-session';
import { gridMapSessions } from './grid-map-sessions';
import type { GridMapSession, GridMapView } from './GridMapSessions';

export const useGridMapSession = (mapKey: string): HeldSession<GridMapDocumentContent> | null => {
  const held = useMemo(() => holdSession(() => gridMapSessions.acquire(mapKey)), [mapKey]);
  return useSyncExternalStore(held.subscribe, held.getSnapshot);
};

export const useExistingGridMapSession = (
  mapKey: string | null,
): HeldSession<GridMapDocumentContent> | null => {
  const store = useMemo(
    () => observeSession(() => (mapKey == null ? null : gridMapSessions.find(mapKey))),
    [mapKey],
  );
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
};

export const useGridMapView = (session: GridMapSession): GridMapView =>
  useSyncExternalStore(
    useCallback((listener) => gridMapSessions.subscribeView(session, listener), [session]),
    useCallback(() => gridMapSessions.getView(session), [session]),
  );

const noopSubscribe = () => () => {};

export const useOptionalGridMapView = (session: GridMapSession | null): GridMapView | null =>
  useSyncExternalStore(
    useCallback(
      (listener) =>
        session == null ? noopSubscribe() : gridMapSessions.subscribeView(session, listener),
      [session],
    ),
    useCallback(
      (): GridMapView | null => (session == null ? null : gridMapSessions.getView(session)),
      [session],
    ),
  );
