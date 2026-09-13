import { type FC, useCallback } from 'react';
import Settings from '@boluo/icons/Settings';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { FormattedMessage } from 'react-intl';
import { usePaneActions } from '../../hooks/usePaneActions';
import { usePaneBelowHasTarget } from '../../hooks/usePaneBelowHasTarget';

export const SpaceSettingsButton: FC<{ spaceId: string }> = ({ spaceId }) => {
  const { togglePane } = usePaneActions();
  const opened = usePaneBelowHasTarget({ type: 'SPACE_SETTINGS', spaceId });
  const handleClick = useCallback(() => {
    togglePane(
      { type: 'SPACE_SETTINGS', spaceId },
      { type: 'SHOW_BELOW', ratio: '2/3' },
    );
  }, [spaceId, togglePane]);

  return (
    <PaneHeaderButton icon={<Settings />} onClick={handleClick} active={opened}>
      <span className="hidden text-xs @xl:inline">
        <FormattedMessage defaultMessage="Space Settings" />
      </span>
    </PaneHeaderButton>
  );
};
