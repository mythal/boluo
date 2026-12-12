import { type FC, useCallback } from 'react';
import Settings from '@boluo/icons/Settings';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { FormattedMessage } from 'react-intl';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';

export const SpaceSettingsButton: FC<{ spaceId: string }> = ({ spaceId }) => {
  const openPane = useOpenPane();
  const opened = useIsPaneOpen({ type: 'SPACE_SETTINGS', spaceId });
  const handleClick = useCallback(() => {
    openPane({ type: 'SPACE_SETTINGS', spaceId }, 'auto', { toggle: true });
  }, [openPane, spaceId]);

  return (
    <PaneHeaderButton icon={<Settings />} onClick={handleClick} active={opened}>
      <span className="hidden text-xs @xl:inline">
        <FormattedMessage defaultMessage="Space Settings" />
      </span>
    </PaneHeaderButton>
  );
};
