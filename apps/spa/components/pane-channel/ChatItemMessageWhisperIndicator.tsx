import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { type ParseResult } from '@boluo/interpreter';
import { useMember } from '../../hooks/useMember';
import { type MessageItem } from '../../state/channel.types';
import { ChatItemMessageShowWhisper } from './ChatItemMessageShowWhisper';
import { ChatItemMessageWhisperTargets } from './ChatItemMessageWhisperTargets';

export const ChatItemMessageWhisperIndicator: FC<{
  message: MessageItem;
  parsed: ParseResult;
}> = ({ message, parsed }) => {
  const member = useMember();
  const { whisperToUsers } = message;
  if (whisperToUsers == null) return null;
  const canSeeTargets =
    member != null &&
    (member.channel.isMaster ||
      member.user.id === message.senderId ||
      whisperToUsers.includes(member.user.id));
  return (
    <span className="text-text-secondary text-sm italic">
      {canSeeTargets ? (
        <ChatItemMessageWhisperTargets
          message={message}
          whisperToUsers={whisperToUsers}
          spaceId={member.space.spaceId}
        />
      ) : (
        <FormattedMessage defaultMessage="(Whisper)" />
      )}
      {parsed.text === '' && (
        <ChatItemMessageShowWhisper
          className="ml-2"
          messageId={message.id}
          userIdList={whisperToUsers}
          channelId={message.channelId}
        />
      )}
    </span>
  );
};
