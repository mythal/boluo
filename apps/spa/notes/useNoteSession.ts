import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { type HeldSession, holdSession, observeSession } from '../documents/held-session';
import type { NoteContent } from '@boluo/note/content';
import type { ImageUpload } from './image-uploads';
import { noteSessions } from './note-sessions';

/** Holds the session of the note. Several components may do so, but one per pane is enough. */
export const useNoteSession = (noteKey: string): HeldSession<NoteContent> | null => {
  const held = useMemo(() => holdSession(() => noteSessions.acquire(noteKey)), [noteKey]);
  return useSyncExternalStore(held.subscribe, held.getSnapshot);
};

export const useExistingNoteSession = (noteKey: string): HeldSession<NoteContent> | null => {
  const store = useMemo(() => observeSession(() => noteSessions.find(noteKey)), [noteKey]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
};

export const useNoteUploads = (noteKey: string): readonly ImageUpload[] =>
  useSyncExternalStore(
    noteSessions.uploads.subscribe,
    useCallback(() => noteSessions.uploads.of(noteKey), [noteKey]),
  );
