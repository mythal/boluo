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

/** Unlike `holdSession`, neither keeps the session alive nor reopens it after disposal. */
export const observeSession = <Content extends DocumentContent>(
  find: () => DocumentSession<Content> | null,
) => {
  let held: HeldSession<Content> | null = null;
  const sync = (session = find()): HeldSession<Content> | null => {
    const status = session?.getSnapshot();
    if (session == null || status == null || status.kind === 'disposed') {
      held = null;
    } else if (held?.session !== session || held.status !== status) {
      held = { session, status };
    }
    return held;
  };
  return {
    subscribe: (notify: () => void) => {
      const session = find();
      sync(session);
      if (session === null) return () => {};
      return session.subscribe(() => {
        sync(session);
        notify();
      });
    },
    getSnapshot: () => held ?? sync(),
  };
};
