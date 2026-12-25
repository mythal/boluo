import type { AccessPolicy, Character } from '@boluo/api';
import { canEditResource, canEditWithMembership } from '../access/permissions';
import { useQueryChannelList } from '@boluo/hooks/useQueryChannelList';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { useCallback } from 'react';

export const isCharacterAccessSelectionInvalid = (
  isLoading: boolean,
  hasError: boolean,
  isAllowed: boolean,
): boolean => !isLoading && !hasError && !isAllowed;

/** Returns null while something needed to tell has not loaded. */
export const useCharacterEditPermission = (character: Character | undefined): boolean | null => {
  const { data: currentUser } = useQueryCurrentUser();
  const { data: space } = useQuerySpace(character?.spaceId);
  const { data: mySpaceMember } = useMySpaceMember(character?.spaceId ?? null);
  const { data: accessChannelMembers, error: accessChannelError } = useQueryChannelMembers(
    character?.accessChannelId,
    character?.spaceId,
  );

  if (character == null) return false;
  if (currentUser === undefined || space === undefined || mySpaceMember === undefined) return null;
  const context = {
    accessPolicy: character.accessPolicy,
    ownerId: character.ownerId,
    userId: currentUser?.id,
    canManageSpace:
      mySpaceMember?.isAdmin === true || (currentUser != null && currentUser.id === space?.ownerId),
  };
  if (character.accessChannelId == null) {
    return canEditResource({
      ...context,
      isResourceMember: mySpaceMember != null,
      isGameMaster: mySpaceMember?.isGameMaster === true,
    });
  }
  // Only members and the owner of the Space may list the members of a private channel.
  const isOutsider =
    accessChannelMembers === undefined && accessChannelError?.code === 'NO_PERMISSION';
  if (accessChannelMembers === undefined && !isOutsider) {
    return canEditWithMembership(context, null);
  }
  const myAccessChannelMember = accessChannelMembers?.members.find(
    ({ user }) => user.id === currentUser?.id,
  );
  return canEditWithMembership(context, {
    isResourceMember: mySpaceMember != null && myAccessChannelMember != null,
    isGameMaster: myAccessChannelMember?.channel.isMaster === true,
  });
};

export const useCanEditCharacter = (character: Character | undefined): boolean =>
  useCharacterEditPermission(character) === true;

export const useCharacterAccessOptions = (character: Character) => {
  const currentUserQuery = useQueryCurrentUser();
  const spaceQuery = useQuerySpace(character.spaceId);
  const spaceMemberQuery = useMySpaceMember(character.spaceId);
  const channelsQuery = useQueryChannelList(character.spaceId);
  const { data: currentUser } = currentUserQuery;
  const { data: space } = spaceQuery;
  const { data: mySpaceMember } = spaceMemberQuery;
  const { data: channels } = channelsQuery;
  const error =
    currentUserQuery.error ??
    spaceQuery.error ??
    spaceMemberQuery.error ??
    channelsQuery.error ??
    null;
  const retry = useCallback(async (): Promise<void> => {
    await Promise.allSettled([
      currentUserQuery.mutate(),
      spaceQuery.mutate(),
      spaceMemberQuery.mutate(),
      channelsQuery.mutate(),
    ]);
  }, [channelsQuery, currentUserQuery, spaceMemberQuery, spaceQuery]);
  const canManageSpace =
    mySpaceMember?.isAdmin === true || (currentUser != null && currentUser.id === space?.ownerId);

  const canUseAccess = useCallback(
    (accessPolicy: AccessPolicy, accessChannelId: string | null): boolean => {
      const channelMember =
        accessChannelId == null
          ? null
          : channels?.find(({ channel }) => channel.id === accessChannelId)?.member;
      return canEditResource({
        accessPolicy,
        ownerId: character.ownerId,
        userId: currentUser?.id,
        isResourceMember:
          mySpaceMember != null && (accessChannelId == null || channelMember != null),
        isGameMaster:
          accessChannelId == null
            ? mySpaceMember?.isGameMaster === true
            : channelMember?.isMaster === true,
        canManageSpace,
      });
    },
    [canManageSpace, channels, character.ownerId, currentUser?.id, mySpaceMember],
  );

  return {
    channels,
    error,
    isLoading:
      currentUserQuery.isLoading ||
      spaceQuery.isLoading ||
      spaceMemberQuery.isLoading ||
      channelsQuery.isLoading,
    isRetrying:
      currentUserQuery.isValidating ||
      spaceQuery.isValidating ||
      spaceMemberQuery.isValidating ||
      channelsQuery.isValidating,
    retry,
    canUseAccess,
  };
};
