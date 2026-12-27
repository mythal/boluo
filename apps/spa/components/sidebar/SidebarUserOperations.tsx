import clsx from 'clsx';
import HelpCircle from '@boluo/icons/HelpCircle';
import LogIn from '@boluo/icons/LogIn';
import Settings from '@boluo/icons/Settings';
import UserIcon from '@boluo/icons/User';
import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { type FC, useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { CurrentUserFailed } from '../CurrentUserFailed';
import { useCurrentUserState } from '../../hooks/useCurrentUserState';
import { FormattedMessage } from 'react-intl';
import { toggle } from '@boluo/utils/function';
import { useIsMobileViewport } from '../../breakpoint';
import { useGetPaneCanvasSize, useOpenPane } from '../../hooks/useOpenPane';
import { getHelpBadgeState, helpBadgeSeenAtom } from '../../state/help.atoms';
import { isSubPaneCoveringMain } from '../../state/panes';
import { mainLoginFormAtom } from '../../state/ui.atoms';
import { isMobileSidebarOpenAtom, openPanesAtom, paneWorkspaceAtom } from '../../state/view.atoms';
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
  get(openPanesAtom).some((pane) => pane.type === 'SETTINGS'),
);

export const isHelpOpenAtom = atom((get) =>
  get(openPanesAtom).some((pane) => pane.type === 'HELP'),
);

export const isLoginOpenAtom = atom((get) =>
  get(openPanesAtom).some((pane) => pane.type === 'LOGIN'),
);

export const isProfileOpenAtom = atom<(id: string) => boolean>((get) => {
  const panes = get(openPanesAtom);
  return (id: string) => panes.some((pane) => pane.type === 'PROFILE' && pane.userId === id);
});

const noopSubscribe = () => () => {};
const useIsHydrated = () =>
  useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

export const SidebarUserOperations: FC<Props> = ({ currentUser }) => {
  const { data: appSettings } = useQueryAppSettings();
  const isUserUnknown = useCurrentUserState().status === 'failed';
  const isHydrated = useIsHydrated();
  const [mountNow] = useState(() => Date.now());
  const isLoginOpen = useAtomValue(isLoginOpenAtom);
  const isHelpOpen = useAtomValue(isHelpOpenAtom);
  const helpBadgeSeen = useAtomValue(helpBadgeSeenAtom);
  const helpBadgeState =
    isHydrated && !isHelpOpen ? getHelpBadgeState(helpBadgeSeen, mountNow) : 'hidden';
  const isSettingsOpen = useAtomValue(isSettingsOpenAtom);
  const isProfileOpen = useAtomValue(isProfileOpenAtom);
  const [folded, setFolded] = useAtom(isUserOperationsFoldedAtom);
  const toggleFolded = useCallback(() => setFolded(toggle), [setFolded]);
  const openPane = useOpenPane();
  const isMobile = useIsMobileViewport();
  const canToggle = !isMobile;

  const mainLoginForm = useAtomValue(mainLoginFormAtom);
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const setMobileSidebarOpen = useSetAtom(isMobileSidebarOpenAtom);
  const getCanvasSize = useGetPaneCanvasSize();
  const handleLogin = useCallback(() => {
    if (currentUser != null) return;
    if (mainLoginForm == null) {
      openPane({ type: 'LOGIN' }, 'auto', { toggle: canToggle });
      return;
    }
    if (isSubPaneCoveringMain({ isMobile, ...getCanvasSize() })) dispatch({ type: 'CLOSE_SUB' });
    setMobileSidebarOpen(false);
    mainLoginForm.focus();
  }, [
    canToggle,
    currentUser,
    dispatch,
    getCanvasSize,
    isMobile,
    mainLoginForm,
    openPane,
    setMobileSidebarOpen,
  ]);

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
      toggle={canToggle && mainLoginForm == null}
      onClick={handleLogin}
      active={isLoginOpen && mainLoginForm == null}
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
        <span className="inline-flex items-center gap-1.5">
          <FormattedMessage defaultMessage="Help" />
          {helpBadgeState !== 'hidden' && (
            <span
              className={clsx(
                'rounded-xs border px-1 py-0 text-[10px] leading-3.5 font-medium transition-colors',
                helpBadgeState === 'unseen'
                  ? 'border-brand-strong/25 bg-brand-strong/10 text-brand-strong'
                  : 'border-border-default bg-surface-muted/60 text-text-muted',
              )}
            >
              <FormattedMessage
                defaultMessage="New"
                description="Small badge on the Help sidebar item"
              />
            </span>
          )}
        </span>
      </SidebarItem>
    ),
    [canToggle, helpBadgeState, isHelpOpen, toggleHelp],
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
            mediaUrls={appSettings}
          />
          <div className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap">
            {currentUser.nickname}
          </div>
        </SidebarGroupHeader>
      ) : (
        <>
          {helpItem}
          {settingsItem}
          {isUserUnknown ? (
            <div className="px-4 py-2 text-sm">
              <CurrentUserFailed />
            </div>
          ) : (
            loginItem
          )}
        </>
      )}
    </div>
  );
};
