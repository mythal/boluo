import { useNameColorMapper } from '../../state/colorVision';
import { type SpaceMemberWithUser } from '@boluo/api';
import { classifyLightOrDark } from '@boluo/theme';
import clsx from 'clsx';
import { type FC, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { Badge } from '@boluo/ui/Badge';
import { getNameColorPresentation, nameContrastPlateClassName } from '@boluo/ui/chat/NameBox';
import { resolveUserDisplayColor } from '../../characters/color';
import { useOpenPane } from '../../hooks/useOpenPane';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { Avatar } from '@boluo/ui/users/Avatar';
import { MemberActionsMenu } from './MemberActionsMenu';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';

interface Props {
  myId: string | null;
  amIAdmin: boolean;
  spaceOwnerId: string | null | undefined;
  member: SpaceMemberWithUser;
}

export const SpaceMemberListItem: FC<Props> = ({
  member: { user, space: spaceMembership },
  spaceOwnerId,
  amIAdmin,
  myId,
}) => {
  const { data: appSettings } = useQueryAppSettings();
  const theme = useResolvedTheme();
  const mapNameColor = useNameColorMapper();
  const nameColor = getNameColorPresentation(
    mapNameColor(resolveUserDisplayColor(user, classifyLightOrDark(theme))),
    theme,
    { type: 'pane' },
  );
  const isAdmin = spaceMembership.isAdmin || spaceOwnerId === user.id;
  const profileUrl = `/profile/${user.id}`;
  const openPane = useOpenPane();
  const openProfile: React.MouseEventHandler<HTMLAnchorElement> = useCallback(
    (e) => {
      e.preventDefault();
      openPane({ type: 'PROFILE', userId: user.id }, 'auto');
    },
    [openPane, user.id],
  );
  const thisIsMe = myId === user.id;
  const amIOwner = myId != null && myId === spaceOwnerId;
  const canManage = amIOwner || (amIAdmin && !isAdmin);

  return (
    <div className="px-pane group grid grid-flow-col grid-cols-[auto_1fr_auto] grid-rows-[auto_auto] items-center gap-x-2 gap-y-1 py-2">
      <a href={profileUrl} className="row-span-full" onClick={openProfile}>
        <Avatar
          id={user.id}
          name={user.nickname}
          avatarId={user.avatarId}
          size="3rem"
          className="rounded-sm"
          mediaUrls={appSettings}
        />
      </a>
      <div>
        <a
          href={profileUrl}
          onClick={openProfile}
          className={clsx(
            'text-lg hover:underline',
            nameColor.useContrastPlate && ['rounded-sm px-1', nameContrastPlateClassName],
          )}
          style={{ color: nameColor.color }}
        >
          {user.nickname}
        </a>

        {isAdmin && (
          <span className="ml-2">
            <Badge>
              {spaceOwnerId === user.id ? (
                <FormattedMessage defaultMessage="Owner" />
              ) : (
                <FormattedMessage defaultMessage="Admin" />
              )}
            </Badge>
          </span>
        )}
        {thisIsMe && (
          <span className="ml-2">
            <Badge>
              <FormattedMessage defaultMessage="Me" />
            </Badge>
          </span>
        )}
      </div>

      <div className="text-text-subtle">{user.username}</div>
      {canManage && !thisIsMe && (
        <div className="row-span-full">
          <MemberActionsMenu
            spaceId={spaceMembership.spaceId}
            user={user}
            isAdmin={spaceMembership.isAdmin}
            canEditAdmins={amIOwner}
          />
        </div>
      )}
    </div>
  );
};
