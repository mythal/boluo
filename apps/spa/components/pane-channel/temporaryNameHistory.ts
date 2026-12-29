import { backwards } from 'list';
import type { ChannelState } from '../../state/channel.reducer';
import type { ChatSpaceState } from '../../state/chat.reducer';
import { otherChannelsByLastMessage } from '../../state/channelHistory';
import { isValidTemporaryNameInput } from './temporaryNameDisclosure';

const searchChannelForTemporaryNames = (
  names: string[],
  channelState: ChannelState,
  userId: string,
  searchLimit: number,
  excludeNames?: ReadonlySet<string>,
) => {
  let count = 0;
  for (const message of backwards(channelState.messages.ordered)) {
    if (
      !message.inGame ||
      message.folded ||
      message.senderId !== userId ||
      message.characterId != null ||
      !isValidTemporaryNameInput(message.name) ||
      excludeNames?.has(message.name) ||
      names.includes(message.name)
    ) {
      continue;
    }
    names.push(message.name);
    if (++count >= searchLimit) return;
  }
};

export const collectTemporaryNameHistory = (
  state: ChatSpaceState,
  channelId: string,
  myId: string,
  defaultTemporaryName?: string,
  excludeNames?: ReadonlySet<string>,
): string[] => {
  const trimmedDefault = defaultTemporaryName?.trim() ?? '';
  const names: string[] =
    isValidTemporaryNameInput(trimmedDefault) && !excludeNames?.has(trimmedDefault)
      ? [trimmedDefault]
      : [];

  const currentChannel = state.channels[channelId];
  if (currentChannel != null) {
    searchChannelForTemporaryNames(names, currentChannel, myId, 2000, excludeNames);
  }

  for (const channel of otherChannelsByLastMessage(state, channelId)) {
    searchChannelForTemporaryNames(names, channel, myId, 100, excludeNames);
  }

  return names;
};
