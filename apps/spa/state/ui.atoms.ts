import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';

export const isDesktopSidebarExpandedAtom = atomWithStorage('boluo-sidebar-expanded', true);

export interface RouteScopedMobileDrawer {
  routeKey: string;
  open: boolean;
}

export const mobileSidebarStateAtom = atom<RouteScopedMobileDrawer | null>(null);

export const mainLoginFormAtom = atom<{ focus: () => void } | null>(null);

export const sidebarContentStateAtom = atom<'CHANNELS' | 'SPACES' | 'CONNECTIONS'>('CHANNELS');
