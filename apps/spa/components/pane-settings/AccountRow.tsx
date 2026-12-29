import type { User } from '@boluo/api';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import UserIcon from '@boluo/icons/User';
import { Button } from '@boluo/ui/Button';
import { Avatar } from '@boluo/ui/users/Avatar';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';
import type { PaneData } from '../../state/pane-specs';
import { LogoutButton } from './LogoutButton';

export const AccountRow: FC<{ currentUser: User }> = ({ currentUser }) => {
  const { data: appSettings } = useQueryAppSettings();
  const openPane = useOpenPane();
  const profilePane: PaneData = { type: 'PROFILE', userId: currentUser.id };
  const isProfileOpen = useIsPaneOpen(profilePane);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex min-w-32 flex-1 items-center gap-3">
        <Avatar
          size={40}
          id={currentUser.id}
          name={currentUser.nickname}
          avatarId={currentUser.avatarId}
          className="h-10 w-10 shrink-0 rounded"
          mediaUrls={appSettings}
        />
        <div className="min-w-0">
          <div className="truncate font-bold">{currentUser.nickname}</div>
          <div className="text-text-secondary truncate text-sm">{currentUser.username}</div>
        </div>
      </div>
      <div className="flex flex-none gap-2">
        <Button
          small
          onClick={() => openPane(profilePane, 'auto', { toggle: true })}
          active={isProfileOpen}
        >
          <UserIcon />
          <span>
            <FormattedMessage defaultMessage="Profile" />
          </span>
        </Button>
        <LogoutButton />
      </div>
    </div>
  );
};
