import { backwards } from 'list';
import type { ChatSpaceState } from '../state/chat.reducer';
import { otherChannelsByLastMessage } from '../state/channelHistory';

export const collectSpokenCharacterIds = (
  state: ChatSpaceState,
  channelId: string,
  myId: string,
): string[] => {
  const ids = new Set<string>();
  const currentChannel = state.channels[channelId];
  const channels = otherChannelsByLastMessage(state, channelId);
  if (currentChannel != null) channels.unshift(currentChannel);
  for (const { messages } of channels) {
    for (const message of backwards(messages.ordered)) {
      if (message.senderId !== myId || !message.inGame || message.folded) continue;
      if (message.characterId != null) ids.add(message.characterId);
    }
  }
  return [...ids];
};
