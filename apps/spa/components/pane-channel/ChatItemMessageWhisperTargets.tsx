import { type FC } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { resolveMemberCharacter } from '../../characters/memberCharacter';
import { useSpaceCharacterMap } from '../../hooks/useChannelCharacter';
import { type MessageItem } from '../../state/channel.types';

// Rows mount while scrolling. Updates from the server already keep both queries fresh.
const ROW_QUERY_CONFIG = { refreshInterval: 0, revalidateIfStale: false };

export const ChatItemMessageWhisperTargets: FC<{
  message: MessageItem;
  whisperToUsers: readonly string[];
  spaceId: string;
}> = ({ message, whisperToUsers, spaceId }) => {
  const intl = useIntl();
  const { data: channelMembers } = useQueryChannelMembers(
    message.channelId,
    spaceId,
    ROW_QUERY_CONFIG,
  );
  const characterById = useSpaceCharacterMap(spaceId, message.inGame ?? false, ROW_QUERY_CONFIG);
  if (channelMembers == null) return <FormattedMessage defaultMessage="(Whisper)" />;

  const excludesMaster = message.whisperExcludesMaster ?? false;
  const targets: string[] = [];
  for (const userId of whisperToUsers) {
    if (userId === message.senderId) continue;
    const target = channelMembers.members.find((member) => member.user.id === userId);
    if (target == null) {
      targets.push(`[${intl.formatMessage({ defaultMessage: 'Left Member' })}]`);
    } else if (message.isMaster || excludesMaster || !target.channel.isMaster) {
      const characterName = resolveMemberCharacter(target.channel, characterById).name;
      targets.push((message.inGame && characterName) || target.user.nickname);
    }
  }
  if (excludesMaster) {
    const isToSenderOnly = targets.length === 0;
    // Nobody but the sender is shown the recipients then.
    if (isToSenderOnly) targets.push(intl.formatMessage({ defaultMessage: 'Myself' }));
  } else if (!message.isMaster || targets.length === 0) {
    targets.unshift(intl.formatMessage({ defaultMessage: 'Master' }));
  }
  return (
    <>
      (
      <FormattedMessage
        defaultMessage="Whisper to {targets}"
        values={{ targets: intl.formatList(targets) }}
      />
      )
    </>
  );
};
