import Plus from '@boluo/icons/Plus';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { type FC } from 'react';
import { useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';

export const SidebarChannelsHeaderNewChannel: FC<{ spaceId: string }> = ({ spaceId }) => {
  const isMobile = useIsMobileViewport();
  const openPane = useOpenPane();
  const intl = useIntl();
  const newChannelLabel = intl.formatMessage({ defaultMessage: 'New Channel' });
  const isCreateChannelPaneOpened = useIsPaneOpen({ type: 'CREATE_CHANNEL', spaceId });

  const handleToggleCreateChannelPane = () => {
    openPane({ type: 'CREATE_CHANNEL', spaceId }, 'auto', { toggle: !isMobile });
  };

  return (
    <ButtonInline
      aria-label={newChannelLabel}
      title={newChannelLabel}
      onClick={handleToggleCreateChannelPane}
      aria-pressed={isCreateChannelPaneOpened}
    >
      <Icon icon={Plus} />
    </ButtonInline>
  );
};
