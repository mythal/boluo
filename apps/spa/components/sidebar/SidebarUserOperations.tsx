import clsx from 'clsx';
import HelpCircle from '@boluo/icons/HelpCircle';
import LogIn from '@boluo/icons/LogIn';
import Settings from '@boluo/icons/Settings';
import UserIcon from '@boluo/icons/User';
import { atom, useAtom, useAtomValue } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { type FC, useCallback, useMemo } from 'react';
import { FormattedMessage } from 'react-intl';
import { toggle } from '@boluo/utils/function';
import { useIsMobileViewport } from '../../breakpoint';
import { useOpenPane } from '../../hooks/useOpenPane';
import { openWorkspacePanesAtom } from '../../state/view.atoms';
import { Avatar } from '@boluo/ui/users/Avatar';
import { SidebarGroupHeader } from './SidebarGroupHeader';
import { SidebarItem } from './SidebarItem';
import { type User } from '@boluo/api';
import { useQueryAppSettings } from '@boluo/hooks/useQueryAppSettings';

interface Props {
  currentUser: User | null | undefined;
}

export const isUserOperationsFoldedAtom = atomWithStorage('isUserOperationsFolded:v0', false);

export const isSettingsOpenAtom = atom((get) =>
  get(openWorkspacePanesAtom).some((pane) => pane.type === 'SETTINGS'),
);

export const isHelpOpenAtom = atom((get) =>
  get(openWorkspacePanesAtom).some((pane) => pane.type === 'HELP'),
);

export const isLoginOpenAtom = atom((get) =>
  get(openWorkspacePanesAtom).some((pane) => pane.type === 'LOGIN'),
);

export const isProfileOpenAtom = atom<(id: string) => boolean>((get) => {
  const panes = get(openWorkspacePanesAtom);
  return (id: string) => panes.some((pane) => pane.type === 'PROFILE' && pane.userId === id);
});

export const SidebarUserOperations: FC<Props> = ({ currentUser }) => {
  const { data: appSettings } = useQueryAppSettings();
  const isLoginOpen = useAtomValue(isLoginOpenAtom);
  const isHelpOpen = useAtomValue(isHelpOpenAtom);
  const isSettingsOpen = useAtomValue(isSettingsOpenAtom);
  const isProfileOpen = useAtomValue(isProfileOpenAtom);
  const [folded, setFolded] = useAtom(isUserOperationsFoldedAtom);
  const toggleFolded = useCallback(() => setFolded(toggle), [setFolded]);
  const openPane = useOpenPane();
  const isMobile = useIsMobileViewport();
  const canToggle = !isMobile;

  const handleToggleLogin = useCallback(() => {
    if (currentUser != null) return;
    openPane({ type: 'LOGIN' }, 'auto', { toggle: canToggle });
  }, [canToggle, currentUser, openPane]);

  const handleToggleSettings = useCallback(() => {
    openPane({ type: 'SETTINGS' }, 'auto', { toggle: canToggle });
  }, [canToggle, openPane]);

  const handleToggleProfile = useCallback(() => {
    if (!currentUser) return;
    openPane({ type: 'PROFILE', userId: currentUser.id }, 'auto', { toggle: canToggle });
  }, [canToggle, currentUser, openPane]);

  const toggleHelp = useCallback(
    () => openPane({ type: 'HELP' }, 'auto', { toggle: canToggle }),
    [canToggle, openPane],
  );

  const loginItem = !currentUser && (
    <SidebarItem
      icon={<LogIn />}
      toggle={canToggle}
      onClick={handleToggleLogin}
      active={isLoginOpen}
    >
      <FormattedMessage defaultMessage="Login" />
    </SidebarItem>
  );
  const settingsItem = (
    <SidebarItem
      icon={<Settings />}
      active={isSettingsOpen}
      toggle={canToggle}
      onClick={handleToggleSettings}
    >
      <FormattedMessage defaultMessage="Settings" />
    </SidebarItem>
  );
  const helpItem = useMemo(
    () => (
      <SidebarItem
        icon={<HelpCircle />}
        active={isHelpOpen}
        toggle={canToggle}
        onClick={toggleHelp}
      >
        <FormattedMessage defaultMessage="Help" />
      </SidebarItem>
    ),
    [canToggle, isHelpOpen, toggleHelp],
  );
  return (
    <div className={'pt-2'}>
      {!folded && currentUser && (
        <>
          {settingsItem}
          {helpItem}
          <SidebarItem
            icon={<UserIcon />}
            active={isProfileOpen(currentUser.id)}
            toggle={canToggle}
            onClick={handleToggleProfile}
          >
            <FormattedMessage defaultMessage="Profile" />
          </SidebarItem>
        </>
      )}

      {currentUser ? (
        <SidebarGroupHeader folded={folded} toggle={toggleFolded}>
          <Avatar
            size={32}
            id={currentUser.id}
            name={currentUser.nickname}
            avatarId={currentUser.avatarId}
            className={clsx('h-6 w-6 rounded')}
            mediaUrl={appSettings?.mediaUrl}
          />
          <div className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
            {currentUser.nickname}
          </div>
        </SidebarGroupHeader>
      ) : (
        <>
          {helpItem}
          {settingsItem}
          {loginItem}
        </>
      )}
    </div>
  );
};
