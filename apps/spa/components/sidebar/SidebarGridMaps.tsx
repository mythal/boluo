import Mountain from '@boluo/icons/Mountain';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';
import { SidebarItem } from './SidebarItem';

export const SidebarGridMaps: FC<{ spaceId: string }> = ({ spaceId }) => {
  const openPane = useOpenPane();
  const canToggle = !useIsMobileViewport();
  const pane = { type: 'GRID_MAPS', spaceId } as const;
  const active = useIsPaneOpen(pane);
  return (
    <div className="pb-2">
      <SidebarItem
        icon={<Mountain />}
        toggle={canToggle}
        active={active}
        onClick={() => openPane(pane, 'auto', { toggle: canToggle })}
      >
        <FormattedMessage defaultMessage="Maps (experimental)" />
      </SidebarItem>
    </div>
  );
};
