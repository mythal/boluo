import { type Channel } from '@boluo/api';
import MoonStar from '@boluo/icons/MoonStar';
import Settings from '@boluo/icons/Settings';
import { type FC, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { PaneHeaderBox } from '../PaneHeaderBox';
import Icon from '@boluo/ui/Icon';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';

interface Props {
  channel: Channel;
}

const SpaceSettingsPaneButton: FC<{ spaceId: string }> = ({ spaceId }) => {
  const openPane = useOpenPane();
  const opened = useIsPaneOpen({ type: 'SPACE_SETTINGS', spaceId });
  const handleClick = useCallback(() => {
    openPane({ type: 'SPACE_SETTINGS', spaceId }, 'auto', { toggle: true });
  }, [openPane, spaceId]);
  return (
    <PaneHeaderButton size="small" onClick={handleClick} active={opened}>
      <Icon icon={MoonStar} />
      <span className="inline @xl:hidden">
        <FormattedMessage defaultMessage="Space" />
      </span>
      <span className="hidden @xl:inline">
        <FormattedMessage defaultMessage="Space Settings" />
      </span>
    </PaneHeaderButton>
  );
};

export const PaneChannelSettingsHeader: FC<Props> = ({ channel }) => {
  return (
    <PaneHeaderBox
      icon={<Settings />}
      operators={<SpaceSettingsPaneButton spaceId={channel.spaceId} />}
    >
      <span className="overflow-hidden overflow-ellipsis whitespace-nowrap">
        <FormattedMessage
          defaultMessage='Settings of "{channelName}" Channel'
          values={{ channelName: channel.name }}
        />
      </span>
    </PaneHeaderBox>
  );
};
