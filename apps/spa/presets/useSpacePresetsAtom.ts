import type { SpaceScopes } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import { atom, type Atom, useStore } from 'jotai';
import { useLayoutEffect, useMemo } from 'react';
import type { SWRConfiguration } from 'swr';
import { loadPresetEntries, type ScopeEntry } from '../entries/scope-entries';
import { usePresetEntries } from '../entries/useScopeEntries';
import { findSharedScope, useSpaceScopes } from '../scopes/space-scopes';
import type { SpacePresetsState } from './types';

const LOADING: SpacePresetsState = { type: 'Loading' };
const ERROR: SpacePresetsState = { type: 'Error' };
const NO_PRESETS: readonly ScopeEntry[] = [];

/** The shared scope never changes once it exists, so open channels need not ask again. */
const UNTIL_SHARED_SCOPE_KNOWN: SWRConfiguration<SpaceScopes> = {
  refreshInterval: (scopes) => (scopes && findSharedScope(scopes) ? 0 : 60_000),
};

export const loadSpacePresets = async (
  spaceId: string,
  knownSharedScopeId: string | undefined,
): Promise<readonly ScopeEntry[]> => {
  const scopeId =
    knownSharedScopeId ??
    findSharedScope(await get('/spaces/scopes', { id: spaceId }).then(unwrap))?.scope.id;
  return scopeId === undefined ? NO_PRESETS : loadPresetEntries(spaceId, scopeId);
};

export const useSpacePresetsAtom = (spaceId: string | undefined): Atom<SpacePresetsState> => {
  const store = useStore();
  const {
    data: scopes,
    error: scopesError,
    isValidating: loadingScopes,
  } = useSpaceScopes(spaceId, UNTIL_SHARED_SCOPE_KNOWN);
  const shared = scopes && findSharedScope(scopes);
  const {
    data: presets,
    error: presetsError,
    isValidating: loadingPresets,
  } = usePresetEntries(spaceId, shared?.scope.id);
  const entries = shared === null ? NO_PRESETS : presets;
  const failed = scopesError != null || presetsError != null;
  const isRefreshing = shared == null ? loadingScopes : loadingPresets;
  const state = useMemo((): SpacePresetsState => {
    if (entries != null) return { type: 'Ready', entries, isRefreshing, lastRefreshFailed: failed };
    return failed ? ERROR : LOADING;
  }, [entries, isRefreshing, failed]);
  const stateAtom = useMemo(() => atom<SpacePresetsState>(LOADING), []);
  useLayoutEffect(() => {
    store.set(stateAtom, state);
  }, [store, stateAtom, state]);
  return stateAtom;
};
