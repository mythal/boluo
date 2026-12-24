import { type User } from '@boluo/api';
import { FloatingBox } from '@boluo/ui/FloatingBox';
import type { MediaUrls } from '@boluo/utils/media';
import { Avatar } from './Avatar';

interface Props {
  user: User;
  mediaUrls: MediaUrls | null | undefined;
}

export const UserCardContent = ({ user, mediaUrls }: Props) => {
  return (
    <div className="flex max-w-50 gap-2 overflow-clip md:max-w-sm">
      <div className="flex-none">
        <Avatar
          className="rounded-sm"
          size="4rem"
          id={user.id}
          name={user.nickname}
          avatarId={user.avatarId}
          mediaUrls={mediaUrls}
        />
      </div>
      <div className="flex flex-col gap-1">
        <div className="font-bold">{user.nickname}</div>
        <div className="text-text-muted text-sm">{user.username}</div>
        {user.bio && <div className="text-text-secondary">{user.bio}</div>}
      </div>
    </div>
  );
};

export const UserCard = ({ user, mediaUrls }: Props) => {
  return (
    <FloatingBox className="p-3">
      <UserCardContent user={user} mediaUrls={mediaUrls} />
    </FloatingBox>
  );
};
