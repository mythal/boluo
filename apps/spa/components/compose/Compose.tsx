'use client';
import type { MemberWithUser, User } from '@boluo/api';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Toast } from '@boluo/ui/Toast';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { type FC, useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import { hasRestorableDraftBackup } from '../../state/compose.reducer';
import { useToastAutoDismiss } from '../../hooks/useToastAutoDismiss';
import { useMediaDrop } from '../../hooks/useMediaDrop';
import { AddDiceButton } from './AddDiceButton';
import { ComposeTextArea } from './ComposeTextArea';
import { InGameSwitchButton } from './InGameSwitchButton';
import { SendButton } from './SendButton';
import { FileButton } from './FileButton';
import { useChannelAtoms, type ChannelAtoms } from '../../hooks/useChannelAtoms';
import { useSend } from '../pane-channel/useSend';
import { EditMessageBanner } from './EditMessageBanner';
import { MediaLine } from './MediaLine';
import { useSettings } from '../../hooks/useSettings';
import { ErrorBoundary } from '../ErrorBoundary';
import { ComposeFallback } from '@boluo/ui/ComposeFallback';
import { useBackupCompose } from '../../hooks/useBackupCompose';
import clsx from 'clsx';
import { ComposeResizer } from './ComposeResizer';
import { composeSizeAtom } from '../../state/compose.atoms';
import { AsCharacterPopover } from './AsCharacterPopover';
import { QuickCharacterPopover } from './QuickCharacterPopover';
import { WhisperMembersLoader } from './WhisperMembersLoader';
import { WhisperTargetPopover } from './WhisperTargetPopover';
import { CommandPopover } from './CommandPopover';
import { StatePopover } from './StatePopover';

interface Props {
  member: MemberWithUser;
  channelAtoms: ChannelAtoms;
}

const DeferredComposeTextArea: FC<{
  parsedAtom: ChannelAtoms['parsedAtom'];
  currentUser: User;
  enterSend: boolean;
  send: () => Promise<void>;
}> = ({ parsedAtom, currentUser, send, enterSend }) => {
  const parsed = useDeferredValue(useAtomValue(parsedAtom));
  const compose = useMemo(
    () => (
      <ComposeTextArea myId={currentUser.id} send={send} enterSend={enterSend} parsed={parsed} />
    ),
    [currentUser.id, enterSend, parsed, send],
  );
  return compose;
};

const ComposeStashToast: FC<{ channelAtoms: ChannelAtoms; hasStashedDraft: boolean }> = ({
  channelAtoms,
  hasStashedDraft,
}) => {
  const [toastId, setToastId] = useAtom(channelAtoms.composeStashToastIdAtom);
  const dispatch = useSetAtom(channelAtoms.composeAtom);
  const activeToastId = hasStashedDraft ? toastId : null;
  const dismissIfCurrent = useCallback(
    (id: string) => setToastId((current) => (current === id ? null : current)),
    [setToastId],
  );
  const pauseHandlers = useToastAutoDismiss(activeToastId, dismissIfCurrent);

  if (activeToastId == null) return null;

  return (
    <Toast
      role="status"
      aria-live="polite"
      {...pauseHandlers}
      className="pointer-events-auto absolute bottom-full left-1/2 z-30 mb-2 max-w-[calc(100%-1.5rem)] -translate-x-1/2 text-sm"
      action={
        <ButtonInline
          variant="primary"
          onClick={() => {
            dispatch({ type: 'reset', payload: { restore: true } });
            setToastId(null);
          }}
          className="shrink-0"
        >
          <FormattedMessage defaultMessage="Restore draft" />
        </ButtonInline>
      }
      onDismiss={() => setToastId(null)}
    >
      <span className="min-w-0">
        <FormattedMessage defaultMessage="Previous input saved; it will be restored after sending or canceling." />
      </span>
    </Toast>
  );
};

export const Compose = ({ member, channelAtoms }: Props) => {
  const { inGameAtom, isWhisperAtom, parsedAtom, isEditingAtom, composeAtom } = channelAtoms;
  const settings = useSettings();
  const enterSend = settings?.enterSend === true;
  const send = useSend();
  const { onDrop } = useMediaDrop();
  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault(); // This is important to prevent the browser's default handling of the data
  };
  const isEditing = useAtomValue(isEditingAtom);
  const hasStashedDraft = useAtomValue(
    useMemo(() => selectAtom(composeAtom, hasRestorableDraftBackup), [composeAtom]),
  );
  const composingAt = useAtomValue(
    useMemo(() => selectAtom(composeAtom, ({ composingAt }) => composingAt), [composeAtom]),
  );
  const composeSource = useAtomValue(
    useMemo(() => selectAtom(composeAtom, ({ source }) => source), [composeAtom]),
  );
  const previewId = useAtomValue(
    useMemo(() => selectAtom(composeAtom, ({ previewId }) => previewId), [composeAtom]),
  );
  const inGame = useAtomValue(inGameAtom);
  const isWhisper = useAtomValue(isWhisperAtom);
  const isExpanded = useAtomValue(composeSizeAtom) === 'LARGE';
  useBackupCompose(
    member.channel.channelId,
    previewId,
    composeSource,
    isEditing || hasStashedDraft,
    composingAt,
  );
  const editMessageBanner = useMemo(() => {
    if (!isEditing) return null;
    return <EditMessageBanner currentUser={member.user} />;
  }, [isEditing, member.user]);
  const composeContainerRef = useRef<HTMLDivElement>(null);
  const textAreaAnchorRef = useRef<HTMLDivElement>(null);
  const fileButton = useMemo(() => <FileButton />, []);
  const inGameSwitchButton = useMemo(() => <InGameSwitchButton />, []);
  const addDiceButton = useMemo(
    () => <AddDiceButton spaceId={member.space.spaceId} />,
    [member.space.spaceId],
  );
  const sendButton = useMemo(
    () => <SendButton send={send} isEditing={isEditing} />,
    [isEditing, send],
  );
  const mediaLine = useMemo(() => <MediaLine />, []);

  return (
    <ErrorBoundary fallback={<ComposeError />}>
      <div
        onDrop={onDrop}
        onDragOver={handleDragOver}
        className="Compose group/compose bg-surface-default standalone-bottom-padding border-border-subtle relative border-t p-2"
      >
        <ComposeResizer composeContainerRef={composeContainerRef} />
        <ComposeStashToast channelAtoms={channelAtoms} hasStashedDraft={hasStashedDraft} />
        {mediaLine}
        {editMessageBanner}
        {!isEditing && (
          <AsCharacterPopover spaceId={member.space.spaceId} anchorRef={textAreaAnchorRef} />
        )}
        <QuickCharacterPopover fallbackAnchorRef={textAreaAnchorRef} />
        <WhisperMembersLoader />
        <WhisperTargetPopover anchorRef={textAreaAnchorRef} />
        <CommandPopover anchorRef={textAreaAnchorRef} />
        <StatePopover spaceId={member.space.spaceId} anchorRef={textAreaAnchorRef} />
        <div
          ref={composeContainerRef}
          data-in-game={inGame}
          data-whisper={isWhisper}
          className={clsx(
            'focus-within:border-border-strong border-border-default relative flex items-end gap-x-1 rounded border',
            isExpanded && 'flex-wrap',
            inGame ? 'bg-message-in-game-bg' : 'bg-message-out-of-game-bg',
            isWhisper && 'border-dashed',
          )}
        >
          {fileButton}
          {inGameSwitchButton}
          <div
            ref={textAreaAnchorRef}
            className={clsx('flex min-w-0', isExpanded ? 'order-first basis-full' : 'flex-1')}
          >
            <DeferredComposeTextArea
              parsedAtom={parsedAtom}
              currentUser={member.user}
              enterSend={enterSend}
              send={send}
            />
          </div>

          <div className="ml-auto flex shrink-0 items-end gap-1">
            {addDiceButton}
            {sendButton}
          </div>
        </div>
      </div>
    </ErrorBoundary>
  );
};

export const ComposeError: FC = () => {
  const { composeAtom } = useChannelAtoms();
  const source = useAtomValue(composeAtom).source;
  return <ComposeFallback source={source} />;
};
