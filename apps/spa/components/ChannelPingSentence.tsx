import { PingSenderName } from '@boluo/ui/chat/PingSenderName';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useResolvePingNickname } from '../channel-ping/hooks';
import type { ChannelPingEntry, WithMaster } from '../channel-ping/store';

interface Props {
  spaceId: string;
  ping: WithMaster<ChannelPingEntry>;
}

export const ChannelPingSentence: FC<Props> = ({ spaceId, ping }) => {
  const resolveNickname = useResolvePingNickname(spaceId);
  const name = ping.state.senderName ?? resolveNickname(ping.senderId, ping.isSelf);
  return (
    <FormattedMessage
      defaultMessage="{name} marked a message"
      values={{ name: <PingSenderName name={name} isMaster={ping.isMaster} /> }}
    />
  );
};
