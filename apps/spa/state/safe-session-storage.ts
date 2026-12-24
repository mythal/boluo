export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const getSessionStorage = (): StorageLike | undefined => {
  try {
    return typeof window === 'undefined' ? undefined : window.sessionStorage;
  } catch {
    return undefined;
  }
};

/**
 * JSON session storage for `atomWithStorage` that normalizes stored values and
 * keeps the atom usable in memory when session storage is unavailable.
 */
export const createSafeSessionStorage = <T>(
  normalize: (value: unknown) => T,
  getStorage: () => StorageLike | undefined = getSessionStorage,
) => ({
  getItem: (key: string, initialValue: T): T => {
    try {
      const stored = getStorage()?.getItem(key);
      return stored == null ? initialValue : normalize(JSON.parse(stored));
    } catch {
      return initialValue;
    }
  },
  setItem: (key: string, value: T): void => {
    try {
      getStorage()?.setItem(key, JSON.stringify(value));
    } catch {
      // Keep the atom useful even when session storage is unavailable.
    }
  },
  removeItem: (key: string): void => {
    try {
      getStorage()?.removeItem(key);
    } catch {
      // Nothing else needs to be cleared when session storage is unavailable.
    }
  },
});
