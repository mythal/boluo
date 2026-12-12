import Plus from '@boluo/icons/Plus';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { type FC } from 'react';
import { useIntl } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';

export const SidebarSpacesHeaderNewSpace: FC = () => {
  const isMobile = useIsMobileViewport();
  const openPane = useOpenPane();
  const intl = useIntl();
  const newSpaceLabel = intl.formatMessage({ defaultMessage: 'New Space' });
  const isCreateSpacePaneOpened = useIsPaneOpen({ type: 'CREATE_SPACE' });

  const handleToggleCreateSpacePane = () => {
    openPane({ type: 'CREATE_SPACE' }, 'auto', { toggle: !isMobile });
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
