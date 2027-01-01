import type { ChatItem } from './channel.types';

export type ChannelFilter = 'ALL' | 'IN_GAME' | 'OOC';

export const matchesFilter = (type: ChannelFilter, item: ChatItem): boolean => {
  if (type === 'OOC' && item.inGame) return false;
  if (type === 'IN_GAME' && !item.inGame) return false;
  return true;
};
