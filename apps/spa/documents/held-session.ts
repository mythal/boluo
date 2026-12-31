import type {
  DocumentContent,
  DocumentSession,
  SessionLease,
  SessionStatus,
} from '@boluo/document-sync';

export interface HeldSession<Content extends DocumentContent> {
  readonly session: DocumentSession<Content>;
  readonly status: SessionStatus;
}

/**
 * A store for `useSyncExternalStore` that holds a session while it is subscribed to, and acquires
 * a new one when the session is discarded. For a single subscriber.
 */
export const holdSession = <Content extends DocumentContent>(
  acquire: () => SessionLease<Content>,
) => {
  let held: HeldSession<Content> | null = null;
  let letGo = () => {};

  const hold = (notify: () => void) => {
    letGo();
    const { session, release } = acquire();
    const unsubscribe = session.subscribe(() => {
      const status = session.getSnapshot();
      if (status.kind === 'disposed') {
        hold(notify);
      } else {
        held = { session, status };
      }
      notify();
    });
    held = { session, status: session.getSnapshot() };
    letGo = () => {
      letGo = () => {};
      unsubscribe();
      release();
    };
  };

  return {
    subscribe: (notify: () => void) => {
      hold(notify);
      return () => letGo();
    },
    getSnapshot: () => held,
  };
};
