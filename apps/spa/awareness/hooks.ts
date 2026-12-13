import type { ClientEvent, JsonValue } from '@boluo/api';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useAtomValue } from 'jotai';
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { connectionStateAtom } from '../state/chat.atoms';
import { AwarenessPublisher, type AwarenessState } from './publisher';
import { awarenessStore } from './store';

export interface Peer<T> {
  readonly connectionId: string;
  readonly sender: string;
  readonly state: T;
}

export interface AwarenessKey<T extends AwarenessState> {
  readonly name: string;
  readonly parse: (state: JsonValue) => T | null;
}

export const useAwareness = <T extends AwarenessState>(
  target: string,
  key: AwarenessKey<T>,
): readonly Peer<T>[] => {
  const { data: currentUser } = useQueryCurrentUser();
  const selfId = currentUser?.id ?? null;
  const states = useSyncExternalStore(
    (listener) => awarenessStore.subscribe(target, listener),
    () => awarenessStore.snapshot(target),
    () => awarenessStore.snapshot(target),
  );
  return useMemo(
    () =>
      states.flatMap(({ connectionId, sender, key: name, state }) => {
        if (name !== key.name || sender === selfId) return [];
        const parsed = key.parse(state);
        return parsed == null ? [] : [{ connectionId, sender, state: parsed }];
      }),
    [states, key, selfId],
  );
};

export const useAwarenessPublisher = <T extends AwarenessState>(
  target: string,
  { name }: AwarenessKey<T>,
): ((state: T | null, immediate?: boolean) => void) => {
  const connectionState = useAtomValue(connectionStateAtom);
  const connection = connectionState.type === 'CONNECTED' ? connectionState.connection : null;
  const connectionRef = useRef<WebSocket | null>(null);
  const publisherRef = useRef<AwarenessPublisher | null>(null);

  useEffect(() => {
    const publisher = new AwarenessPublisher((next) => {
      const socket = connectionRef.current;
      if (socket?.readyState !== WebSocket.OPEN) return;
      const event: ClientEvent = { type: 'AWARENESS', target, key: name, state: next };
      socket.send(JSON.stringify(event));
    });
    publisherRef.current = publisher;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') publisher.clearNow();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      publisher.clearNow();
      publisherRef.current = null;
    };
  }, [target, name]);

  useEffect(() => {
    connectionRef.current = connection;
    if (connection != null) publisherRef.current?.reconnected();
  }, [connection, target, name]);

  return useCallback((state: T | null, immediate = false) => {
    publisherRef.current?.set(state, immediate);
  }, []);
};

export const usePublishAwareness = <T extends AwarenessState>(
  target: string,
  key: AwarenessKey<T>,
  state: T | null,
) => {
  const publish = useAwarenessPublisher(target, key);
  useEffect(() => {
    publish(state);
  }, [publish, state, target, key.name]);
};
