import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { type FC } from 'react';
import { useMember } from '../../hooks/useMember';
import { ChannelExportButton } from './ChannelExportButton';
import { type ChannelHeaderState } from './ChannelHeader';
import { ChannelHeaderFilter } from './ChannelHeaderFilter';
import { ChannelHeaderFilterShowArchive } from './ChannelHeaderFilterShowArchive';
import { ChannelSettingsButton } from './ChannelSettingsButton';
import { MemberJoinButton } from './MemberJoinButton';
import { MemberLeaveButton } from './MemberLeaveButton';

interface Props {
  channelId: string;
  spaceId?: string;
  setHeaderState: (state: ChannelHeaderState) => void;
}

export const ChannelHeaderMore: FC<Props> = ({ channelId, spaceId, setHeaderState }) => {
  const { data: channel } = useQueryChannel(channelId, spaceId);
  const { data: channelMembers } = useQueryChannelMembers(channelId, spaceId);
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
  } else if (channel != null && channelMembers != null) {
    memberButton = <MemberJoinButton channel={channel} />;
  }

  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1.5 px-2 py-2">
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
