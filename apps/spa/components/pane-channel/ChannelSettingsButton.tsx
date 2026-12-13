import Settings from '@boluo/icons/Settings';
import { type FC, type MouseEventHandler, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';
import Icon from '@boluo/ui/Icon';

interface Props {
  channelId: string;
}

export const ChannelSettingsButton: FC<Props> = ({ channelId }) => {
  const openPane = useOpenPane();
  const opened = useIsPaneOpen({ type: 'CHANNEL_SETTINGS', channelId });
  const handleClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (e) => {
      e.stopPropagation();
      openPane({ type: 'CHANNEL_SETTINGS', channelId }, 'auto', { toggle: true });
    },
    [openPane, channelId],
  );
  return (
    <PaneHeaderButton onClick={handleClick} active={opened}>
      <Icon icon={Settings} />
      <span className="hidden @xl:inline">
        <FormattedMessage defaultMessage="Channel Settings" />
      </span>
    </PaneHeaderButton>
  );
};
