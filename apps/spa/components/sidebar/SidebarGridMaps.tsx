import Mountain from '@boluo/icons/Mountain';
import { useAtomValue } from 'jotai';
import { type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { usePaneLimit } from '../../hooks/useMaxPane';
import { usePaneToggle } from '../../hooks/usePaneToggle';
import { hasOpenPane } from '../../state/panes';
import { panesAtom } from '../../state/view.atoms';
import { SidebarItem } from './SidebarItem';

export const SidebarGridMaps: FC<{ spaceId: string }> = ({ spaceId }) => {
  const panes = useAtomValue(panesAtom);
  const togglePane = usePaneToggle();
  const canToggle = usePaneLimit() > 1;
  const pane = { type: 'GRID_MAPS', spaceId } as const;
  return (
    <div className="pb-2">
      <SidebarItem
        icon={<Mountain />}
        toggle={canToggle}
        active={hasOpenPane(panes, pane)}
        onClick={() => togglePane(pane)}
      >
        <FormattedMessage defaultMessage="Maps (experimental)" />
      </SidebarItem>
    </div>
  );
};
