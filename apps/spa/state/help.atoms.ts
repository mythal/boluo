import { isRecord } from '@boluo/utils/object';
import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';

export type HelpTabId = 'DICE' | 'CHAT' | 'CHARACTERS' | 'NOTES';

export const helpTabAtom = atom<HelpTabId>('DICE');

export const CURRENT_HELP_VERSION = 1;
export const HELP_BADGE_LINGER_MS = 7 * 24 * 60 * 60 * 1000;

export interface HelpBadgeSeen {
  version: number;
  firstSeenAt: number;
}

export type HelpBadgeState = 'unseen' | 'lingering' | 'hidden';

export const parseHelpBadgeSeen = (value: unknown): HelpBadgeSeen | null => {
  if (
    !isRecord(value) ||
    typeof value.version !== 'number' ||
    !Number.isInteger(value.version) ||
    typeof value.firstSeenAt !== 'number' ||
    !Number.isFinite(value.firstSeenAt)
  ) {
    return null;
  }
  return { version: value.version, firstSeenAt: value.firstSeenAt };
};

export const getHelpBadgeState = (
  seen: HelpBadgeSeen | null,
  now: number,
  currentVersion = CURRENT_HELP_VERSION,
  lingerMs = HELP_BADGE_LINGER_MS,
): HelpBadgeState => {
  if (seen === null || seen.version < currentVersion) {
    return 'unseen';
  }
  return now - seen.firstSeenAt < lingerMs ? 'lingering' : 'hidden';
};

export const recordHelpSeen = (
  seen: HelpBadgeSeen | null,
  now: number,
  currentVersion = CURRENT_HELP_VERSION,
): HelpBadgeSeen => {
  if (seen !== null && seen.version >= currentVersion) {
    return seen;
  }
  return { version: currentVersion, firstSeenAt: now };
};

const rawHelpBadgeSeenAtom = atomWithStorage<unknown>('helpBadgeSeen:v0', null, undefined, {
  getOnInit: true,
});

export const helpBadgeSeenAtom = atom(
  (get) => parseHelpBadgeSeen(get(rawHelpBadgeSeenAtom)),
  (get, set, now: number = Date.now()) => {
    const current = parseHelpBadgeSeen(get(rawHelpBadgeSeenAtom));
    const next = recordHelpSeen(current, now);
    if (next !== current) {
      set(rawHelpBadgeSeenAtom, next);
    }
  },
);
