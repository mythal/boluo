import { useStore } from 'jotai';
import { useCallback } from 'react';
import { useIntl } from 'react-intl';
import { saveDraftInWorker } from '../state/compose-backup.worker-client';
import { chatAtom } from '../state/chat.atoms';
import { useSetBanner } from './useBanner';
import { useChannelAtoms } from './useChannelAtoms';
import { useChannelId } from './useChannelId';

export const useShelveOrphanedEdit = (): (() => boolean) => {
  const intl = useIntl();
  const store = useStore();
  const channelId = useChannelId();
  const { composeAtom } = useChannelAtoms();
  const setBanner = useSetBanner();
  return useCallback(() => {
    const { edit, previewId, source } = store.get(composeAtom);
    if (edit == null || store.get(chatAtom).channels[channelId]?.messages.has(previewId)) {
      return false;
    }
    if (source.trim() !== '') {
      saveDraftInWorker(channelId, previewId, source);
    }
    store.set(composeAtom, { type: 'sent', payload: { edit: true } });
    setBanner({
      level: 'WARNING',
      content: intl.formatMessage({
        defaultMessage:
          'The message you were editing was deleted. Your edits have been saved as a draft.',
      }),
    });
    return true;
  }, [channelId, composeAtom, intl, setBanner, store]);
};
