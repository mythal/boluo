import ScrollText from '@boluo/icons/ScrollText';
import { type FC, type MouseEventHandler, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { usePaneActions } from '../../hooks/usePaneActions';
import Icon from '@boluo/ui/Icon';
import { usePaneBelowHasTarget } from '../../hooks/usePaneBelowHasTarget';

interface Props {
  channelId: string;
}

export const ChannelExportButton: FC<Props> = ({ channelId }) => {
  const { togglePane } = usePaneActions();
  const opened = usePaneBelowHasTarget({ type: 'CHANNEL_EXPORT', channelId });
  const handleClick: MouseEventHandler<HTMLButtonElement> = useCallback(
    (e) => {
      e.stopPropagation();
      togglePane(
        { type: 'CHANNEL_EXPORT', channelId },
        { type: 'SHOW_BELOW', ratio: '1/3' },
      );
    },
    [togglePane, channelId],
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
