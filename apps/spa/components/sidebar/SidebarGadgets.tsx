import Dice from '@boluo/icons/Dice';
import Mountain from '@boluo/icons/Mountain';
import NotebookText from '@boluo/icons/NotebookText';
import { toggle } from '@boluo/utils/function';
import { useAtom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { type FC, type ReactNode } from 'react';
import { FormattedMessage } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';
import type { PaneData } from '../../state/pane-specs';
import { SidebarItem } from './SidebarItem';
import { SidebarSectionHeader } from './SidebarSectionHeader';

const isSidebarGadgetsFoldedAtom = atomWithStorage('isSidebarGadgetsFolded:v0', false);

const SidebarPaneItem: FC<{ pane: PaneData; icon: ReactNode; children: ReactNode }> = ({
  pane,
  icon,
  children,
}) => {
  const openPane = useOpenPane();
  const canToggle = !useIsMobileViewport();
  const active = useIsPaneOpen(pane);
  return (
    <SidebarItem
      icon={icon}
      toggle={canToggle}
      active={active}
      onClick={() => openPane(pane, 'auto', { toggle: canToggle })}
    >
      {children}
    </SidebarItem>
  );
};

export const SidebarGadgets: FC<{ spaceId: string }> = ({ spaceId }) => {
  const [folded, setFolded] = useAtom(isSidebarGadgetsFoldedAtom);
  return (
    <div className="mt-2 pb-2">
      <div className="border-sidebar-border mx-4 mb-1 border-t" />
      <SidebarSectionHeader
        title={<FormattedMessage defaultMessage="Gadgets" />}
        folded={folded}
        onToggleFold={() => setFolded(toggle)}
      />
      {!folded && (
        <>
          <SidebarPaneItem pane={{ type: 'NOTES', spaceId }} icon={<NotebookText />}>
            <FormattedMessage defaultMessage="Notebook" />
          </SidebarPaneItem>
          <SidebarPaneItem pane={{ type: 'DICE_PRESETS', spaceId }} icon={<Dice />}>
            <FormattedMessage defaultMessage="Dice presets" />
          </SidebarPaneItem>
          <SidebarPaneItem pane={{ type: 'GRID_MAPS', spaceId }} icon={<Mountain />}>
            <FormattedMessage defaultMessage="Maps (experimental)" />
          </SidebarPaneItem>
        </>
      )}
    </div>
  );
};
