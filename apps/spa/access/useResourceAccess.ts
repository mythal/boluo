import type { AccessPolicy, ResourceAccess } from '@boluo/api';
import { useQueryChannelList } from '@boluo/hooks/useQueryChannelList';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useMySpaceMember } from '@boluo/hooks/useQueryMySpaceMember';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { useCallback } from 'react';
import { canEditResource, canEditWithMembership } from './permissions';

export interface AccessControlled {
  spaceId: string;
  ownerId: string | null;
  accessPolicy: AccessPolicy;
  accessChannelId: string | null;
}

/** Returns null while something needed to tell has not loaded. */
export const useEditPermission = (resource: AccessControlled | undefined): boolean | null => {
  const { data: currentUser } = useQueryCurrentUser();
  const { data: space } = useQuerySpace(resource?.spaceId);
  const { data: mySpaceMember } = useMySpaceMember(resource?.spaceId ?? null);
  const { data: accessChannelMembers, error: accessChannelError } = useQueryChannelMembers(
    resource?.accessChannelId,
    resource?.spaceId,
  );

  if (resource == null) return false;
  if (currentUser === undefined || space === undefined || mySpaceMember === undefined) return null;
  const context = {
    accessPolicy: resource.accessPolicy,
    ownerId: resource.ownerId,
    userId: currentUser?.id,
    canManageSpace:
      mySpaceMember?.isAdmin === true || (currentUser != null && currentUser.id === space?.ownerId),
  };
  if (resource.accessChannelId == null) {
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

export const useAccessOptions = (spaceId: string, ownerId: string | null) => {
  const currentUserQuery = useQueryCurrentUser();
  const spaceQuery = useQuerySpace(spaceId);
  const spaceMemberQuery = useMySpaceMember(spaceId);
  const channelsQuery = useQueryChannelList(spaceId);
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

  const isLoading =
    currentUserQuery.isLoading ||
    spaceQuery.isLoading ||
    spaceMemberQuery.isLoading ||
    channelsQuery.isLoading;
  const isKnown = !isLoading && error == null;

  /** Whether the current user could not edit with this access. False while that is unknown. */
  const locksOut = useCallback(
    ({ accessPolicy, accessChannelId }: ResourceAccess): boolean => {
      if (!isKnown) return false;
      const channelMember =
        accessChannelId == null
          ? null
          : channels?.find(({ channel }) => channel.id === accessChannelId)?.member;
      return !canEditResource({
        accessPolicy,
        ownerId,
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
    [canManageSpace, channels, currentUser?.id, isKnown, mySpaceMember, ownerId],
  );

  return {
    channels,
    error,
    isLoading,
    isRetrying:
      currentUserQuery.isValidating ||
      spaceQuery.isValidating ||
      spaceMemberQuery.isValidating ||
      channelsQuery.isValidating,
    retry,
    locksOut,
  };
};
