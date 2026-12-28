import type { MemberWithUser, UserStatus } from '@boluo/api';

export const sortChannelMembers = (
  members: readonly MemberWithUser[],
  userStatusMap: Record<string, UserStatus> | undefined,
): MemberWithUser[] => {
  const rank = ({ user, channel }: MemberWithUser): number => {
    if (channel.isMaster) return 0;
    return userStatusMap?.[user.id]?.kind === 'ONLINE' ? 1 : 2;
  };
  return [...members].sort(
    (a, b) => rank(a) - rank(b) || a.user.username.localeCompare(b.user.username),
  );
};
