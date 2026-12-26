import type { ApiError } from '@boluo/api';
import { COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';
import { ROLL_COMPONENT_TYPE } from '@boluo/components/roll';
import { useQueryEntries } from '@boluo/hooks/useQueryEntries';
import { useQueryEntriesByComponent } from '@boluo/hooks/useQueryEntriesByComponent';
import { useMemo } from 'react';
import { entriesFromMatches, joinEntryComponents, type ScopeEntry } from './scope-entries';

export interface ScopeEntriesQuery {
  data: ScopeEntry[] | undefined;
  error: ApiError | undefined;
  isValidating: boolean;
}

export const useScopeEntries = (
  spaceId: string | undefined,
  scopeId: string | undefined,
): ScopeEntriesQuery => {
  const entries = useQueryEntries(spaceId, scopeId);
  const counters = useQueryEntriesByComponent(spaceId, scopeId, COUNTER_COMPONENT_TYPE);
  const rolls = useQueryEntriesByComponent(spaceId, scopeId, ROLL_COMPONENT_TYPE);
  const data = useMemo(
    () =>
      entries.data &&
      counters.data &&
      rolls.data &&
      joinEntryComponents(entries.data, [...counters.data, ...rolls.data]),
    [entries.data, counters.data, rolls.data],
  );
  return {
    data,
    error: entries.error ?? counters.error ?? rolls.error,
    isValidating: entries.isValidating || counters.isValidating || rolls.isValidating,
  };
};

export const usePresetEntries = (
  spaceId: string | undefined,
  scopeId: string | undefined,
): ScopeEntriesQuery => {
  const {
    data: matches,
    error,
    isValidating,
  } = useQueryEntriesByComponent(spaceId, scopeId, ROLL_COMPONENT_TYPE);
  const data = useMemo(() => matches && entriesFromMatches(matches), [matches]);
  return { data, error, isValidating };
};
