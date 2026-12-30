import type { ChannelMember } from '@boluo/api';

export type PostDefaultComposeAction = 'USE_DEFAULT_CHARACTER' | 'SET_IN_GAME' | 'NONE';

export const shouldAutoSetCreatedCharacterAsDefault = (
  channelMember: Pick<ChannelMember, 'characterId' | 'characterName'>,
  createdName: string,
): boolean => {
  if (channelMember.characterId != null) return false;
  const currentDefaultName = channelMember.characterName.trim();
  return currentDefaultName === '' || currentDefaultName === createdName.trim();
};

export const resolvePostDefaultComposeAction = ({
  hasAsTarget,
  isEditing,
  inGame,
}: {
  hasAsTarget: boolean;
  isEditing: boolean;
  inGame: boolean;
}): PostDefaultComposeAction => {
  if (hasAsTarget || isEditing) return 'USE_DEFAULT_CHARACTER';
  if (!inGame) return 'SET_IN_GAME';
  return 'NONE';
};
