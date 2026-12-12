import ScrollText from '@boluo/icons/ScrollText';
import { type FC, type MouseEventHandler, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';
import Icon from '@boluo/ui/Icon';

interface Props {
  channelId: string;
}

export const ChannelExportButton: FC<Props> = ({ channelId }) => {
  const openPane = useOpenPane();
  const opened = useIsPaneOpen({ type: 'CHANNEL_EXPORT', channelId });
  const handleClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (e) => {
      e.stopPropagation();
      openPane({ type: 'CHANNEL_EXPORT', channelId }, 'auto', { toggle: true });
    },
    [openPane, channelId],
  );
  return (
    <PaneHeaderButton onClick={handleClick} active={opened}>
      <Icon icon={ScrollText} />
      <span className="hidden @xl:inline">
        <FormattedMessage defaultMessage="Export" />
      </span>
    </PaneHeaderButton>
  );
};
