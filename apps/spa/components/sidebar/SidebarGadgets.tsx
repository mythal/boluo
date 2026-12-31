import Dice from '@boluo/icons/Dice';
import Mountain from '@boluo/icons/Mountain';
import NotebookText from '@boluo/icons/NotebookText';
import Sparkles from '@boluo/icons/Sparkles';
import { toggle } from '@boluo/utils/function';
import { useAtom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { type FC, lazy, type ReactNode, Suspense, useState, useSyncExternalStore } from 'react';
import { FormattedMessage } from 'react-intl';
import { useIsMobileViewport } from '../../breakpoint';
import { useIsPaneOpen, useOpenPane } from '../../hooks/useOpenPane';
import type { PaneData } from '../../state/pane-specs';
import { SidebarItem } from './SidebarItem';
import { SidebarSectionHeader } from './SidebarSectionHeader';

const NewYear2027Roll = lazy(() => import('./NewYear2027Roll'));

const NEW_YEAR_2027_START = new Date(2026, 11, 31, 0, 0, 0).getTime();
const NEW_YEAR_2027_END = new Date(2027, 0, 8, 0, 0, 0).getTime();
const emptySubscribe = () => () => {};
const isNewYear2027Season = () => {
  const now = Date.now();
  return now >= NEW_YEAR_2027_START && now < NEW_YEAR_2027_END;
};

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
  const showNewYear2027 = useSyncExternalStore(emptySubscribe, isNewYear2027Season, () => false);
  const [rollKey, setRollKey] = useState(0);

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
            <FormattedMessage defaultMessage="Dice tray" />
          </SidebarPaneItem>
          <SidebarPaneItem pane={{ type: 'GRID_MAPS', spaceId }} icon={<Mountain />}>
            <FormattedMessage defaultMessage="Atlas" />
          </SidebarPaneItem>
          {showNewYear2027 && (
            <SidebarItem icon={<Sparkles />} onClick={() => setRollKey((count) => count + 1)}>
              ???
            </SidebarItem>
          )}
        </>
      )}
      {rollKey > 0 && (
        <Suspense fallback={null}>
          <NewYear2027Roll key={rollKey} onDone={() => setRollKey(0)} />
        </Suspense>
      )}
    </div>
  );
};
