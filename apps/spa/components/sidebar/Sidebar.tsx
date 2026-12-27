import { type User } from '@boluo/api';
import { useIsClient } from '@boluo/hooks/useIsClient';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import clsx from 'clsx';
import { useAtomValue } from 'jotai';
import { type FC, type ReactNode, useEffect, useRef } from 'react';
import { useIsMobileViewport } from '../../breakpoint';
import { useCurrentUserState } from '../../hooks/useCurrentUserState';
import { useSetThemeColor } from '../../hooks/useSetThemeColor';
import { isDesktopSidebarExpandedAtom, sidebarContentStateAtom } from '../../state/ui.atoms';
import { isMobileSidebarOpenAtom } from '../../state/view.atoms';
import { AppOperations } from './AppOperations';
import { ConnectionIndicatior } from './ConnectionIndicator';
import { SidebarChannels } from './SidebarChannels';
import { SidebarCharacters } from './SidebarCharacters';
import { SidebarConnectionSelector } from './SidebarConnectionSelector';
import { SidebarContentLoading } from './SidebarContentLoading';
import { SidebarGadgets } from './SidebarGadgets';
import { SidebarGuestContent } from './SidebarGuestContent';
import { SidebarSpaceList } from './SidebarSpaceList';
import { SpaceOptions } from './SidebarSpaceOptions';
import { SidebarUserOperations } from './SidebarUserOperations';

interface Props {
  spaceId?: string;
}

const SidebarContent: FC<{ spaceId: string; currentUser: User | undefined | null }> = ({
  spaceId,
  currentUser,
}) => {
  const { data: space, isLoading } = useQuerySpace(spaceId);
  const contentState = useAtomValue(sidebarContentStateAtom);
  if (space == null) {
    if (isLoading) {
      return <div>{/* placeholder */}</div>;
    }
    return <SidebarSpaceList currentUser={currentUser} currentSpaceId={spaceId} />;
  }
  return (
    <>
      <SpaceOptions space={space} />
      {contentState === 'CHANNELS' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <SidebarChannels spaceId={space.id} />
          <SidebarCharacters key={space.id} spaceId={space.id} currentUser={currentUser} />
          <SidebarGadgets spaceId={space.id} />
        </div>
      )}
      {contentState === 'SPACES' && (
        <SidebarSpaceList currentUser={currentUser} currentSpaceId={spaceId} />
      )}
    </>
  );
};

export const Sidebar: FC<Props> = ({ spaceId }) => {
  const currentUserState = useCurrentUserState();
  const currentUser = currentUserState.status === 'user' ? currentUserState.user : null;
  const isClient = useIsClient();
  const isMobile = useIsMobileViewport();
  const contentState = useAtomValue(sidebarContentStateAtom);
  const desktopExpanded = useAtomValue(isDesktopSidebarExpandedAtom);
  const mobileOpen = useAtomValue(isMobileSidebarOpenAtom);
  const sidebarRef = useRef<HTMLDivElement | null>(null);

  const isExpanded = isMobile ? mobileOpen : desktopExpanded;
  useSetThemeColor(isExpanded);

  useEffect(() => {
    if (!isMobile || !mobileOpen) return undefined;
    const sidebar = sidebarRef.current;
    if (!sidebar) return undefined;
    const previousActive =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!sidebar.contains(document.activeElement)) {
      sidebar.focus({ preventScroll: true });
    }
    return () => {
      if (
        previousActive?.isConnected &&
        (document.activeElement == null ||
          document.activeElement === document.body ||
          sidebar.contains(document.activeElement))
      ) {
        previousActive.focus({ preventScroll: true });
      }
    };
  }, [isMobile, mobileOpen]);

  if (!isExpanded) {
    return null;
  }

  const content: ReactNode = (() => {
    if (!isClient) return <SidebarContentLoading />;
    if (contentState === 'CONNECTIONS') return <SidebarConnectionSelector />;
    if (spaceId != null) return <SidebarContent spaceId={spaceId} currentUser={currentUser} />;
    if (currentUserState.status === 'loading') return <SidebarContentLoading />;
    if (currentUser == null) return <SidebarGuestContent />;
    return <SidebarSpaceList currentUser={currentUser} currentSpaceId={null} />;
  })();

  return (
    <div
      ref={sidebarRef}
      tabIndex={isMobile ? -1 : undefined}
      className={clsx(
        'Sidebar bg-sidebar-bg standalone-bottom-padding border-sidebar-border flex h-full min-h-0 flex-none flex-col border-r focus:outline-none',
        isMobile
          ? 'animate-pane-pop-in z-drawer absolute inset-y-0 left-0 max-w-[82vw] shadow-2xl'
          : 'relative',
      )}
    >
      <div className="w-sidebar relative flex max-w-full grow flex-col justify-between overflow-hidden">
        {content}

        <div>
          <AppOperations currentUser={currentUser} />
          {currentUserState.status !== 'loading' && (
            <SidebarUserOperations currentUser={currentUser} />
          )}
          {isClient && <ConnectionIndicatior spaceId={spaceId} />}
        </div>
      </div>
    </div>
  );
};
