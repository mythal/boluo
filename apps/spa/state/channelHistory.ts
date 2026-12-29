import { last } from 'list';
import type { ChannelState } from './channel.reducer';
import type { ChatSpaceState } from './chat.reducer';

export const otherChannelsByLastMessage = (
  state: ChatSpaceState,
  channelId: string,
): ChannelState[] =>
  Object.values(state.channels)
    .flatMap((channel) => {
      if (channel.id === channelId) return [];
      const lastMessage = last(channel.messages.ordered);
      if (lastMessage == null) return [];
      return [{ channel, lastMessageTime: Date.parse(lastMessage.created) }];
    })
    .sort((a, b) => b.lastMessageTime - a.lastMessageTime)
    .map(({ channel }) => channel);
