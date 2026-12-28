import { safePolygon, useHover, useInteractions } from '@floating-ui/react';
import { type Channel, type MemberWithUser, type UserStatus } from '@boluo/api';
import clsx from 'clsx';
import HatGlasses from '@boluo/icons/HatGlasses';
import Mask from '@boluo/icons/Mask';
import React, { type FC, useState } from 'react';
import Icon from '@boluo/ui/Icon';
import { Avatar } from '@boluo/ui/users/Avatar';
import { Popover } from '@boluo/ui/Popover';
import { usePopover } from '@boluo/ui/hooks/usePopover';
import { GameMasterBadge } from './GameMasterBadge';
import { MemberCard } from './MemberCard';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { LampOnline } from '@boluo/ui/LampOneline';
import type { ResolvedMemberCharacter } from '../../characters/memberCharacter';

interface Props {
  member: MemberWithUser;
  resolvedCharacter: ResolvedMemberCharacter;
  channel: Channel;
  mini?: boolean;
  isMemberCardOpen: boolean;
  setOpenedMemberCardUserId: React.Dispatch<React.SetStateAction<string | null>>;
  canIKick: boolean;
  canIEditMaster: boolean;
  status: UserStatus | undefined;
}

export const MemberListItem: FC<Props> = ({
  member,
  resolvedCharacter,
  canIKick,
  status,
  channel,
  canIEditMaster,
  mini = false,
  isMemberCardOpen,
  setOpenedMemberCardUserId,
}) => {
  const { data: appSettings } = useQueryAppSettings();
  const [isOpenedByHover, setIsOpenedByHover] = useState(false);
  const popover = usePopover({
    open: isMemberCardOpen,
    onOpenChange: (open, reason) => {
      if (open) {
        setIsOpenedByHover(reason === 'hover');
        setOpenedMemberCardUserId(member.user.id);
      } else {
        setOpenedMemberCardUserId((prevUserId) =>
          prevUserId === member.user.id ? null : prevUserId,
        );
      }
    },
    placement: 'left-start',
    hasArrow: true,
  });
  const hover = useHover(popover.context, {
    enabled: mini,
    delay: { open: 150, close: 0 },
    handleClose: safePolygon(),
  });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover]);
  const { user, channel: channelMember } = member;
  const displayCharacterName = resolvedCharacter.name;
  const hasCharacterName = displayCharacterName !== '';
  const offline = status == null || status.kind !== 'ONLINE';

  return (
    <>
      <button
        className={clsx(
          'grid grid-flow-col items-center gap-x-1',
          hasCharacterName ? 'grid-rows-2' : 'grid-rows-1',
          'hover:bg-surface-muted pressed:bg-surface-interactive-active group relative w-full cursor-pointer py-1 text-sm',
          mini ? 'grid-cols-1 px-2' : 'grid-cols-[auto_minmax(0,1fr)_auto] px-3',
        )}
        {...getReferenceProps(popover.triggerProps)}
      >
        <div className="relative row-span-full h-8 w-8 flex-none">
          <Avatar
            size="2rem"
            name={user.nickname}
            id={user.id}
            avatarId={user.avatarId}
            className="rounded-sm"
            mediaUrls={appSettings}
          />
          {status && <LampOnline isOn={status.kind === 'ONLINE'} />}
        </div>
        {!mini && (
          <>
            {hasCharacterName && (
              <span className={clsx(offline ? 'text-text-muted' : '', 'text-left', 'truncate')}>
                <Icon icon={resolvedCharacter.type === 'Character' ? HatGlasses : Mask} />{' '}
                {displayCharacterName}
              </span>
            )}
            <span className={clsx(hasCharacterName ? '' : 'row-span-full', 'text-left')}>
              {
                <span
                  className={clsx(
                    offline ? 'text-text-secondary' : hasCharacterName ? 'text-text-secondary' : '',
                    'truncate',
                  )}
                >
                  {user.nickname}
                </span>
              }
            </span>
            <span className="row-span-full space-x-1">
              {channelMember.isMaster && <GameMasterBadge />}
            </span>
          </>
        )}
      </button>
      <Popover
        popover={{ ...popover, floatingProps: getFloatingProps(popover.floatingProps) }}
        focus={isOpenedByHover ? 'stay' : 'box'}
        aria-label={member.user.nickname}
        className="w-80 p-3"
      >
        <MemberCard
          channel={channel}
          user={member.user}
          membership={{ member: member.channel, resolvedCharacter }}
          spaceMember={member.space}
          canIEditMaster={canIEditMaster}
          status={status}
          canIKick={canIKick}
        />
      </Popover>
    </>
  );
};
