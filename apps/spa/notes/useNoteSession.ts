import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { type HeldSession, holdSession } from '../documents/held-session';
import type { NoteContent } from '@boluo/note/content';
import { useCurrentUserId } from '@boluo/hooks/useQueryCurrentUser';
import type { DocumentRef } from '../documents/transport';
import type { ImageUpload } from './image-uploads';
import { noteSessions } from './note-sessions';
import { noteKeyOf } from './NoteSessions';

/** Null until it is known who is logged in. */
export const useNoteKey = ({ spaceId, documentId }: DocumentRef): string | null => {
  const user = useCurrentUserId();
  return user === undefined ? null : noteKeyOf({ user, spaceId, documentId });
};

/** Holds the session of the note. Several components may do so, but one per pane is enough. */
export const useNoteSession = (noteKey: string): HeldSession<NoteContent> | null => {
  const held = useMemo(() => holdSession(() => noteSessions.acquire(noteKey)), [noteKey]);
  return useSyncExternalStore(held.subscribe, held.getSnapshot);
};

const observeExistingSession = (noteKey: string) => {
  let held: HeldSession<NoteContent> | null = null;
  const sync = (session = noteSessions.find(noteKey)): HeldSession<NoteContent> | null => {
    if (session === null) {
      held = null;
      return held;
    }
    const status = session.getSnapshot();
    if (status.kind === 'disposed') {
      held = null;
      return held;
    }
    if (held?.session !== session || held.status !== status) {
      held = { session, status };
    }
    return held;
  };
  return {
    subscribe: (notify: () => void) => {
      const session = noteSessions.find(noteKey);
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

/** Observes an existing session without acquiring or reopening it after disposal. */
export const useExistingNoteSession = (noteKey: string): HeldSession<NoteContent> | null => {
  const store = useMemo(() => observeExistingSession(noteKey), [noteKey]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
};

export const useNoteUploads = (noteKey: string): readonly ImageUpload[] =>
  useSyncExternalStore(
    noteSessions.uploads.subscribe,
    useCallback(() => noteSessions.uploads.of(noteKey), [noteKey]),
  );
