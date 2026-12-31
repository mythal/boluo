import { useCallback, useSyncExternalStore } from 'react';
import { documentSessionHost } from './session-host';

export const useLiveNotePreview = (spaceId: string, documentId: string): string | null => {
  const subscribe = useCallback(
    (listener: () => void) =>
      documentSessionHost()?.subscribePreviewText(spaceId, documentId, listener) ?? (() => {}),
    [spaceId, documentId],
  );
  const getSnapshot = useCallback(
    () => documentSessionHost()?.readPreviewText(spaceId, documentId) ?? null,
    [spaceId, documentId],
  );
  return useSyncExternalStore(subscribe, getSnapshot, () => null);
};
