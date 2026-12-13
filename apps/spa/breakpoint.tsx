import screens from '@boluo/ui/screens.json';
import { createContext, type FC, type ReactNode, use, useSyncExternalStore } from 'react';

const DESKTOP_MIN_WIDTH_QUERY = `(min-width: ${screens.md}px)`;

const readIsMobileViewport = (): boolean =>
  typeof window !== 'undefined' && !window.matchMedia(DESKTOP_MIN_WIDTH_QUERY).matches;

const subscribeMobileViewport = (onStoreChange: () => void): (() => void) => {
  const mediaQuery = window.matchMedia(DESKTOP_MIN_WIDTH_QUERY);
  mediaQuery.addEventListener('change', onStoreChange);
  return () => mediaQuery.removeEventListener('change', onStoreChange);
};

const getServerIsMobile = (): boolean => false;

const MobileViewportContext = createContext<boolean | null>(null);

export const BreakpointProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const isMobile = useSyncExternalStore(
    subscribeMobileViewport,
    readIsMobileViewport,
    getServerIsMobile,
  );
  return <MobileViewportContext value={isMobile}>{children}</MobileViewportContext>;
};

export const useIsMobileViewport = (): boolean => {
  const isMobile = use(MobileViewportContext);
  return isMobile ?? readIsMobileViewport();
};
