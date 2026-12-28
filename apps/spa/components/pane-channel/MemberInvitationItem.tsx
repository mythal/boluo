import { FloatingPortal } from '@floating-ui/react';
import { type Channel, type SpaceMember, type User, type UserStatus } from '@boluo/api';
import { type FC, useState } from 'react';
import { Avatar } from '@boluo/ui/users/Avatar';
import { usePopover } from '@boluo/ui/hooks/usePopover';
import { MemberCard } from './MemberCard';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { LampOnline } from '@boluo/ui/LampOneline';

interface Props {
  user: User;
  channel: Channel;
  spaceMember: SpaceMember;
  status: UserStatus | undefined;
}

export const MemberInvitationItem: FC<Props> = ({ user, spaceMember, channel, status }) => {
  const { data: appSettings } = useQueryAppSettings();
  const [showMemberCard, setShowMemberCard] = useState(false);
  const popover = usePopover({
    open: showMemberCard,
    onOpenChange: setShowMemberCard,
    placement: 'left-start',
  });

  return (
    <>
      <button
        className="MemberInvitationItem hover:bg-surface-muted active:bg-surface-interactive-active group relative flex w-full cursor-pointer items-center gap-1 rounded-sm p-1 text-left text-sm"
        {...popover.triggerProps}
      >
        <div className="h-6 w-6 flex-none">
          <Avatar
            size="1.5rem"
            name={user.nickname}
            id={user.id}
            avatarId={user.avatarId}
            className="rounded-sm"
            mediaUrls={appSettings}
          />
          {status?.kind === 'ONLINE' && <LampOnline isOn />}
        </div>
        <span className="space-x-1">
          <span>{user.nickname}</span>
        </span>
      </button>
      {showMemberCard && (
        <FloatingPortal>
          <MemberCard
            channel={channel}
            user={user}
            status={status}
            spaceMember={spaceMember}
            canIInvite
            {...popover.floatingProps}
          />
        </FloatingPortal>
      )}
    </>
  );
};
