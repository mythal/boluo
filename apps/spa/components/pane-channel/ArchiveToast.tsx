import { useMutateMessageArchive } from '@boluo/hooks/useMutateMessageArchive';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Toast } from '@boluo/ui/Toast';
import { identity, neverMind } from '@boluo/utils/function';
import { atom, useAtomValue, useSetAtom } from 'jotai';
import { type FC, useCallback, useMemo } from 'react';
import { FormattedMessage } from 'react-intl';
import { useChannel } from '../../hooks/useChannel';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { useToastAutoDismiss } from '../../hooks/useToastAutoDismiss';
import { chatAtom } from '../../state/chat.atoms';
import { reportSwrError } from '../../swr-error';

export const ArchiveToast: FC<{ channelId: string }> = ({ channelId }) => {
  const { undoableArchiveMessageIdAtom, showArchivedAtom } = useChannelAtoms();
  // The endpoint toggles, so undo would archive a message that someone else has already restored.
  const hiddenMessageIdAtom = useMemo(
    () =>
      atom((get) => {
        const messageId = get(undoableArchiveMessageIdAtom);
        if (messageId == null || get(showArchivedAtom)) return null;
        const message = get(chatAtom).channels[channelId]?.messages.get(messageId);
        return message?.folded ? messageId : null;
      }),
    [channelId, showArchivedAtom, undoableArchiveMessageIdAtom],
  );
  const messageId = useAtomValue(hiddenMessageIdAtom);
  if (messageId == null) return null;
  return <UndoArchiveToast key={messageId} messageId={messageId} />;
};

const UndoArchiveToast: FC<{ messageId: string }> = ({ messageId }) => {
  const spaceId = useChannel()?.spaceId;
  const setUndoableArchive = useSetAtom(useChannelAtoms().undoableArchiveMessageIdAtom);
  const dismiss = useCallback(
    (id: string) => setUndoableArchive((current) => (current === id ? null : current)),
    [setUndoableArchive],
  );
  const pauseHandlers = useToastAutoDismiss(messageId, dismiss);
  const {
    trigger: restore,
    isMutating: isRestoring,
    error,
  } = useMutateMessageArchive(messageId, spaceId, {
    revalidate: false,
    populateCache: identity,
    onSuccess: () => dismiss(messageId),
    onError: reportSwrError,
  });

  return (
    <Toast
      {...pauseHandlers}
      className="pointer-events-auto"
      action={
        <ButtonInline
          variant="primary"
          disabled={isRestoring}
          onClick={() => void restore().catch(neverMind)}
          className="shrink-0"
        >
          <FormattedMessage defaultMessage="Undo" />
        </ButtonInline>
      }
      onDismiss={() => dismiss(messageId)}
    >
      <span className="min-w-0">
        {error != null ? (
          <FormattedMessage defaultMessage="Failed to restore the message" />
        ) : (
          <FormattedMessage defaultMessage="Message archived" />
        )}
      </span>
    </Toast>
  );
};
