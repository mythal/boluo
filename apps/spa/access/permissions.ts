import type { AccessPolicy } from '@boluo/api';

export interface ResourceAccessContext {
  accessPolicy: AccessPolicy;
  ownerId: string | null;
  userId: string | null | undefined;
  isResourceMember: boolean;
  isGameMaster: boolean;
  canManageSpace: boolean;
}

// This client-side check only controls whether edit UI is shown; server mutations remain
// authoritative. Keep it aligned with the server's AccessPolicy::can_edit implementation,
// including its resource-membership owner semantics.
export const canEditResource = ({
  accessPolicy,
  ownerId,
  userId,
  isResourceMember,
  isGameMaster,
  canManageSpace,
}: ResourceAccessContext): boolean => {
  if (userId == null) return false;
  const isOwner = isResourceMember && ownerId === userId;
  switch (accessPolicy) {
    case 'PUBLIC':
      return canManageSpace || isOwner || isGameMaster;
    case 'COLLABORATIVE':
      return canManageSpace || isResourceMember;
    case 'PERSONAL':
      return isOwner;
    case 'SECRET':
      return isOwner || isGameMaster;
    case 'GAME_MASTER':
      return isGameMaster;
  }
};
