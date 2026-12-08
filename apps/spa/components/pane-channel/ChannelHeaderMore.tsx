import { type FC } from 'react';
import { ChannelSettingsButton } from './ChannelSettingsButton';
import { MemberLeaveButton } from './MemberLeaveButton';
import { type ChannelHeaderState } from './ChannelHeader';
import { ChannelHeaderFilter } from './ChannelHeaderFilter';
import { ChannelHeaderFilterShowArchive } from './ChannelHeaderFilterShowArchive';
import { MemberJoinButton } from './MemberJoinButton';
import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { ChannelExportButton } from './ChannelExportButton';
import { useMember } from '../../hooks/useMember';

interface Props {
  channelId: string;
  spaceId?: string;
  setHeaderState: (state: ChannelHeaderState) => void;
}

export const ChannelHeaderMore: FC<Props> = ({ channelId, spaceId, setHeaderState }) => {
  const { data: channel } = useQueryChannel(channelId, spaceId);
  const { data: currentUser } = useQueryCurrentUser();
  const member = useMember();

  let memberButton = null;
  if (currentUser == null) {
    // Keep the button hidden
  } else if (member) {
    memberButton = (
      <MemberLeaveButton
        channelId={channelId}
        spaceId={spaceId}
        onSuccess={() => setHeaderState('DEFAULT')}
      />
    );
  } else if (channel != null) {
    memberButton = <MemberJoinButton channel={channel} />;
  }

  return (
    <div className="bg-pane-header-bg pl-pane flex items-baseline gap-x-1 gap-y-1 py-2 pr-2">
      <ChannelHeaderFilter />
      <ChannelHeaderFilterShowArchive />
      <div className="grow" />
      {memberButton}
      {member?.space.isAdmin && (
        <div className="flex-none">
          <ChannelSettingsButton channelId={channelId} />
        </div>
      )}
      {member?.channel.channelId === channelId && (
        <div className="flex-none">
          <ChannelExportButton channelId={channelId} />
        </div>
      )}
    </div>
  );
};
