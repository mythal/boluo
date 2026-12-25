import type { Atom, createStore } from 'jotai';
import type { ComposeCountersState } from './types';

export const waitForEditPermission = (
  store: Pick<ReturnType<typeof createStore>, 'get' | 'sub'>,
  countersStateAtom: Atom<ComposeCountersState>,
  scopeId: string,
  timeoutMs: number,
): Promise<boolean | null> =>
  new Promise((resolve) => {
    const read = (): boolean | null => {
      const state = store.get(countersStateAtom);
      return state.type === 'Ready' && state.scopeId === scopeId ? state.canEdit : null;
    };
    const finish = (canEdit: boolean | null) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(canEdit);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    const unsubscribe = store.sub(countersStateAtom, () => {
      const canEdit = read();
      if (canEdit !== null) finish(canEdit);
    });
    const canEdit = read();
    if (canEdit !== null) finish(canEdit);
  });
