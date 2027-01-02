import type { Channel, User } from '@boluo/api';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';
import { useQueryCharacterUsages } from '@boluo/hooks/useQueryCharacterUsages';
import Hash from '@boluo/icons/Hash';
import Users from '@boluo/icons/Users';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { Avatar } from '@boluo/ui/users/Avatar';
import { useAtomValue } from 'jotai';
import { useMemo, type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useOpenPane } from '../../hooks/useOpenPane';
import { openPanesAtom } from '../../state/view.atoms';

interface Props {
  spaceId: string;
  characterId: string;
}

interface UsagesByUser {
  user: User;
  channels: Channel[];
}

export const CharacterUsageList: FC<Props> = ({ spaceId, characterId }) => {
  const { data: usages, error, isLoading } = useQueryCharacterUsages(spaceId, characterId);
  const { data: appSettings } = useQueryAppSettings();
  const openPane = useOpenPane();
  const openPanes = useAtomValue(openPanesAtom);
  const usagesByUser = useMemo(() => {
    const groups = new Map<string, UsagesByUser>();
    for (const { channel, user } of usages ?? []) {
      const group = groups.get(user.id);
      if (group) {
        group.channels.push(channel);
      } else {
        groups.set(user.id, { user, channels: [channel] });
      }
    }
    return Array.from(groups.values());
  }, [usages]);

  const isChannelOpen = (channelId: string): boolean =>
    openPanes.some((pane) => pane.type === 'CHANNEL' && pane.channelId === channelId);

  if (!isLoading && !error && usages?.length === 0) {
    return null;
  }

  return (
    <section className="border-border-subtle space-y-2 border-t pt-4 @lg:space-y-2.5 @lg:pt-5">
      <div className="flex items-center gap-1.5">
        <Users className="text-text-secondary h-4 w-4 shrink-0" />
        <h3 className="text-text-primary text-sm font-semibold">
          <FormattedMessage defaultMessage="Used by" />
        </h3>
      </div>
      {isLoading && <div className="text-text-muted text-sm">…</div>}
      {error && (
        <div className="text-state-warning-text text-sm">
          <FormattedMessage defaultMessage="Character usage could not be loaded." />
        </div>
      )}
      {usages != null && usages.length > 0 && (
        <ul className="space-y-2">
          {usagesByUser.map(({ channels, user }) => (
            <li key={user.id} className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Avatar
                  id={user.id}
                  name={user.nickname}
                  avatarId={user.avatarId}
                  size="2rem"
                  className="shrink-0 rounded-sm"
                  mediaUrls={appSettings}
                />
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{user.nickname}</div>
                  <div className="text-text-muted truncate text-xs">@{user.username}</div>
                </div>
              </div>
              <div className="flex max-w-full flex-wrap gap-1.5">
                {channels.map((channel) => (
                  <ButtonInline
                    key={channel.id}
                    aria-pressed={isChannelOpen(channel.id)}
                    onClick={() => openPane({ type: 'CHANNEL', channelId: channel.id }, 'auto')}
                  >
                    <Hash />
                    <span className="max-w-32 truncate">{channel.name}</span>
                  </ButtonInline>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
