import { atom } from 'jotai';
import { atomFamily } from 'jotai-family';
import { atomWithStorage } from 'jotai/utils';
import { createSafeSessionStorage } from './safe-session-storage';

const MAX_STORED_IDS = 50;

export const normalizeRecentIds = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.filter((id): id is string => typeof id === 'string' && id !== '')),
  ].slice(0, MAX_STORED_IDS);
};

/** Ids used at once come in the order they are written, and keep it. */
export const recordRecentIds = (
  recentIds: readonly string[],
  usedIds: readonly string[],
): string[] => [...new Set([...usedIds, ...recentIds])].slice(0, MAX_STORED_IDS);

export const sortByRecentUse = <T extends { key: string }>(
  items: readonly T[],
  recentKeys: readonly string[],
): T[] => {
  const recency = (key: string) => {
    const index = recentKeys.indexOf(key);
    return index === -1 ? recentKeys.length : index;
  };
  return [...items].sort((a, b) => recency(a.key) - recency(b.key));
};

const recentIdsStorage = createSafeSessionStorage(normalizeRecentIds);

export interface RecentIdsKey {
  spaceId: string;
  userId: string;
}

export const createRecentIdsAtomFamily = (storagePrefix: string) =>
  atomFamily(
    ({ spaceId, userId }: RecentIdsKey) => {
      const storedAtom = atomWithStorage<string[]>(
        `${storagePrefix}:${userId}:${spaceId}`,
        [],
        recentIdsStorage,
        { getOnInit: true },
      );
      return atom(
        (get) => get(storedAtom),
        (get, set, usedIds: readonly string[]) => {
          if (usedIds.length === 0) return;
          set(storedAtom, recordRecentIds(get(storedAtom), usedIds));
        },
      );
    },
    (left, right) => left.spaceId === right.spaceId && left.userId === right.userId,
  );
