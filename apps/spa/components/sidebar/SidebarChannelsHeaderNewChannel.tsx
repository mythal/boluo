import Plus from '@boluo/icons/Plus';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { useAtomValue } from 'jotai';
import { type FC, useMemo } from 'react';
import { useIntl } from 'react-intl';
import { usePaneActions } from '../../hooks/usePaneActions';
import { paneInstancesAtom } from '../../state/view.atoms';
import { hasPaneWithTarget } from '../../state/pane-workspace';

export const SidebarChannelsHeaderNewChannel: FC<{ spaceId: string }> = ({ spaceId }) => {
  const panes = useAtomValue(paneInstancesAtom);
  const { togglePane } = usePaneActions();
  const intl = useIntl();
  const newChannelLabel = intl.formatMessage({ defaultMessage: 'New Channel' });
  const isCreateChannelPaneOpened = useMemo(
    () => hasPaneWithTarget(panes, { type: 'CREATE_CHANNEL', spaceId }),
    [panes, spaceId],
  );

  const handleToggleCreateChannelPane = () => {
    togglePane({ type: 'CREATE_CHANNEL', spaceId });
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
