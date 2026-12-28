import type { SpaceMemberWithUser } from '@boluo/api';

/** The server sends space members as an unordered map, so every list has to sort them. */
export const sortSpaceMembers = (
  members: Record<string, SpaceMemberWithUser>,
  ownerId: string | null | undefined,
): SpaceMemberWithUser[] => {
  const rank = ({ user, space }: SpaceMemberWithUser): number => {
    if (user.id === ownerId) return 0;
    return space.isAdmin ? 1 : 2;
  };
  return Object.values(members).sort(
    (a, b) =>
      rank(a) - rank(b) ||
      Date.parse(a.space.joinDate) - Date.parse(b.space.joinDate) ||
      a.user.username.localeCompare(b.user.username),
  );
};
