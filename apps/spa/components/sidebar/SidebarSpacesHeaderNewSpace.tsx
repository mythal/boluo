import Plus from '@boluo/icons/Plus';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { useAtomValue } from 'jotai';
import { type FC, useMemo } from 'react';
import { useIntl } from 'react-intl';
import { usePaneActions } from '../../hooks/usePaneActions';
import { paneInstancesAtom } from '../../state/view.atoms';
import { hasPaneWithTarget } from '../../state/pane-workspace';

export const SidebarSpacesHeaderNewSpace: FC = () => {
  const panes = useAtomValue(paneInstancesAtom);
  const { togglePane } = usePaneActions();
  const intl = useIntl();
  const newSpaceLabel = intl.formatMessage({ defaultMessage: 'New Space' });
  const isCreateSpacePaneOpened = useMemo(
    () => hasPaneWithTarget(panes, { type: 'CREATE_SPACE' }),
    [panes],
  );

  const handleToggleCreateSpacePane = () => {
    togglePane({ type: 'CREATE_SPACE' });
  };

  return (
    <ButtonInline
      aria-label={newSpaceLabel}
      title={newSpaceLabel}
      onClick={handleToggleCreateSpacePane}
      aria-pressed={isCreateSpacePaneOpened}
    >
      <Icon icon={Plus} />
    </ButtonInline>
  );
};
