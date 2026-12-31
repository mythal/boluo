import { type ChannelMember } from '@boluo/api';
import { useAtomValue, useSetAtom } from 'jotai';
import { type FC, type ReactNode, useDeferredValue, useEffect } from 'react';
import { FormattedMessage } from 'react-intl';
import { useChannel } from '../../hooks/useChannel';
import { useChannelAtoms } from '../../hooks/useChannelAtoms';
import { calledScriptAssetIds } from '../../script-rolls/evaluate';
import { scriptRunner } from '../../script-rolls/script-runs';
import { Content } from './Content';
import { ContentWhisperTo } from './SelfPreviewContentWhisperTo';
import { SelfPreviewPlaceholder } from './SelfPreviewPlaceholder';

interface Props {
  nameNode: ReactNode;
  inGameIndicator?: ReactNode;
  myMember: ChannelMember;
  mediaNode: ReactNode;
  hidePlaceholder: boolean;
}

export const SelfPreviewContent: FC<Props> = ({
  nameNode,
  inGameIndicator,
  myMember,
  mediaNode,
  hidePlaceholder,
}) => {
  const { parsedAtom, inGameAtom, composeAtom, isEditingAtom, lastWhisperRecipientsAtom } =
    useChannelAtoms();
  const inGame = useAtomValue(inGameAtom);
  const isEditing = useAtomValue(isEditingAtom);
  const parsed = useAtomValue(parsedAtom);
  const setLastWhisperRecipients = useSetAtom(lastWhisperRecipientsAtom);
  const { whisper } = parsed;

  useEffect(() => {
    if (whisper != null) setLastWhisperRecipients(whisper);
  }, [whisper, setLastWhisperRecipients]);

  // Load the script while the message is being written, so that sending does not wait for it.
  const spaceId = useChannel()?.spaceId;
  const scriptAssetIds = [...calledScriptAssetIds(parsed.entities)].join(' ');
  useEffect(() => {
    if (spaceId === undefined || scriptAssetIds === '') return;
    for (const scriptAssetId of scriptAssetIds.split(' ')) {
      void scriptRunner.prepare({ spaceId, scriptAssetId });
    }
  }, [spaceId, scriptAssetIds]);

  const deferredParsed = useDeferredValue(parsed);
  return (
    <div className="items-between pr-message-compact irc:pr-message flex h-full min-h-8 flex-col gap-1">
      {whisper != null && !isEditing && (
        <ContentWhisperTo
          inGame={inGame}
          channelId={myMember.channelId}
          whisper={whisper}
          myId={myMember.userId}
        />
      )}
      {whisper != null && isEditing && (
        <div className="text-text-secondary pt-1 text-sm">
          <FormattedMessage defaultMessage="Editing does not change who can see this message" />
        </div>
      )}
      <div>
        {parsed.entities.length > 0 ? (
          <Content
            source={deferredParsed.text}
            entities={deferredParsed.entities}
            isAction={deferredParsed.isAction}
            isArchived={false}
            isPreview
            partialCalls={deferredParsed.partialCalls}
            nameNode={nameNode}
            inGameIndicator={inGameIndicator}
          />
        ) : (
          <SelfPreviewPlaceholder
            channelId={myMember.channelId}
            inGame={inGame}
            composeAtom={composeAtom}
            faded={hidePlaceholder}
          />
        )}
      </div>
      {mediaNode}
    </div>
  );
};
