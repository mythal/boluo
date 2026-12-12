'use client';
import { useIsClient } from '@boluo/hooks/useIsClient';
import { useQuerySettings } from '@boluo/hooks/useQuerySettings';
import type { Settings } from '@boluo/settings';
import {
  getThemeFromCookie,
  resolveSystemTheme,
  setThemeToDom,
  writeThemeToCookie,
} from '@boluo/theme';
import type { ResolvedTheme, Theme } from '@boluo/types';
import { IsTouchContext, useDetectIsTouch } from '@boluo/ui/hooks/useIsTouch';
import { isApple } from '@boluo/utils/browser';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { type FC, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';
import { BreakpointProvider, useIsMobileViewport } from '../breakpoint';
import { useBackendUrlSetupEffect } from '../hooks/useBackendUrlSetupEffect';
import { BannerContext } from '../hooks/useBannerNode';
import { useCustomThemeOverrides } from '../hooks/useCustomThemeOverrides';
import { ResolvedThemeContext } from '../hooks/useResolvedTheme';
import { SettingsContext } from '../hooks/useSettings';
import { useUpdateViewHeight } from '../hooks/useUpdateViewHeight';
import { isDesktopSidebarExpandedAtom } from '../state/ui.atoms';
import { isMobileSidebarOpenAtom, routeAtom } from '../state/view.atoms';
import { ChatInvite } from './ChatInvite';
import { ChatNotFound } from './ChatNotFound';
import { ChatRoot } from './ChatRoot';
import { ChatSpace } from './ChatSpace';
import { NewVersionBanner } from './NewVersionBanner';
import { PaneEmpty } from './PaneEmpty';
import { PaneLoading } from './PaneLoading';
import { Sidebar } from './sidebar/Sidebar';

const useThemeSetup = (settings: Settings | undefined | null): ResolvedTheme => {
  const themeFromSettings = settings?.theme;
  const [theme, setTheme] = useState<Theme>('system');
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>('light');
  // Cookie and matchMedia are client-only, so the theme is corrected after mount.
  /* eslint-disable @eslint-react/set-state-in-effect */
  useEffect(() => {
    const themeFromCookie = getThemeFromCookie();
    if (themeFromSettings) {
      if (themeFromCookie !== themeFromSettings) {
        writeThemeToCookie(themeFromSettings);
      }
      setTheme(themeFromSettings);
    } else if (themeFromCookie) {
      setTheme(themeFromCookie);
    }
  }, [themeFromSettings]);
  useEffect(() => {
    setThemeToDom(theme);
    setResolvedTheme(resolveSystemTheme(theme));
  }, [theme]);
  /* eslint-enable @eslint-react/set-state-in-effect */
  return resolvedTheme;
};

const AppShell: FC<{ bannerRef: React.RefObject<HTMLDivElement | null> }> = ({ bannerRef }) => {
  const route = useAtomValue(routeAtom);
  const isClient = useIsClient();
  const isMobile = useIsMobileViewport();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useAtom(isMobileSidebarOpenAtom);
  const setDesktopSidebarExpanded = useSetAtom(isDesktopSidebarExpandedAtom);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === '/' && (isApple() ? event.metaKey : event.ctrlKey)) {
        if (isMobile) {
          setMobileSidebarOpen((x) => !x);
        } else {
          setDesktopSidebarExpanded((x) => !x);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobile, setDesktopSidebarExpanded, setMobileSidebarOpen]);

  useEffect(() => {
    if (!isMobile || !mobileSidebarOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      event.preventDefault();
      setMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isMobile, mobileSidebarOpen, setMobileSidebarOpen]);

  const spaceId = route.type === 'SPACE' ? route.spaceId : undefined;

  const content = !isClient ? (
    <PaneEmpty />
  ) : (
    <Suspense fallback={<PaneLoading />}>
      {route.type === 'SPACE' && <ChatSpace key={route.spaceId} spaceId={route.spaceId} />}
      {route.type === 'NOT_FOUND' && <ChatNotFound />}
      {route.type === 'ROOT' && <ChatRoot />}
      {route.type === 'INVITE' && <ChatInvite spaceId={route.spaceId} token={route.token} />}
    </Suspense>
  );

  return (
    <div className="view-height accent-brand-strong flex flex-col overflow-hidden">
      <div className="shrink-0">
        <NewVersionBanner />
        <div ref={bannerRef} />
      </div>

      <div className="relative isolate flex min-h-0 flex-1 overflow-hidden">
        {!isMobile && <Sidebar spaceId={spaceId} />}

        <ChatContentBox>{content}</ChatContentBox>

        {isMobile && mobileSidebarOpen && (
          <>
            <div
              aria-hidden
              onClick={() => setMobileSidebarOpen(false)}
              className="bg-surface-backdrop z-drawer absolute inset-0"
            />
            <Sidebar spaceId={spaceId} />
          </>
        )}
      </div>
    </div>
  );
};

const Chat: FC = () => {
  const { data: settings } = useQuerySettings();
  const bannerRef = useRef<HTMLDivElement | null>(null);
  useBackendUrlSetupEffect();
  const resolvedTheme = useThemeSetup(settings);
  useUpdateViewHeight();
  useCustomThemeOverrides(settings);

  useEffect(() => {
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehaviorY = 'none';
    return () => {
      document.documentElement.style.overflow = '';
      document.documentElement.style.overscrollBehaviorY = '';
    };
  }, []);
  const isTouch = useDetectIsTouch();

  return (
    <SettingsContext value={settings}>
      <ResolvedThemeContext value={resolvedTheme}>
        <BannerContext value={bannerRef}>
          <IsTouchContext value={isTouch}>
            <BreakpointProvider>
              <AppShell bannerRef={bannerRef} />
            </BreakpointProvider>
          </IsTouchContext>
        </BannerContext>
      </ResolvedThemeContext>
    </SettingsContext>
  );
};

export const ChatContentBox: FC<{ children: ReactNode }> = ({ children }) => {
  return (
    <div className="ChatContentBox relative flex h-full min-h-0 min-w-0 flex-1 flex-nowrap overflow-hidden">
      {children}
    </div>
  );
};

// To facilitate lazy loading, use the default export
export default Chat;
