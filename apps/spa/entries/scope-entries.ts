import type { EntryComponent, EntryComponentMatch, EntryMetadata } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';
import { ROLL_COMPONENT_TYPE } from '@boluo/components/roll';
import { unwrap } from '@boluo/utils/result';

/** The components that names in a message can refer to. */
export const NAMED_COMPONENT_TYPES = [COUNTER_COMPONENT_TYPE, ROLL_COMPONENT_TYPE] as const;

export type NamedComponentType = (typeof NAMED_COMPONENT_TYPES)[number];

export type ScopeEntry = EntryMetadata & {
  components: Partial<Record<NamedComponentType, EntryComponent>>;
};

const NO_ENTRIES: readonly ScopeEntry[] = [];

export const loadedEntries = (
  state: { type: string; entries?: readonly ScopeEntry[] } | null,
): readonly ScopeEntry[] => state?.entries ?? NO_ENTRIES;

/** Matches of entries that are not listed are left out. */
export const joinEntryComponents = (
  entries: readonly EntryMetadata[],
  matches: readonly EntryComponentMatch[],
): ScopeEntry[] => {
  const joined = new Map(entries.map((entry) => [entry.id, { ...entry, components: {} }]));
  for (const { id, componentType, component } of matches) {
    const entry: ScopeEntry | undefined = joined.get(id);
    if (entry) entry.components[componentType as NamedComponentType] = component;
  }
  return [...joined.values()];
};

export const entriesFromMatches = (matches: readonly EntryComponentMatch[]): ScopeEntry[] =>
  joinEntryComponents(
    matches.map(({ component: _, componentType: __, ...metadata }) => metadata),
    matches,
  );

const loadMatches = (
  spaceId: string,
  scopeId: string,
  componentType: NamedComponentType,
): Promise<EntryComponentMatch[]> =>
  get('/entries/by_component', { spaceId, scopeId, componentType }).then(unwrap);

export const loadScopeEntries = async (spaceId: string, scopeId: string): Promise<ScopeEntry[]> => {
  const [entries, ...matches] = await Promise.all([
    get('/entries/by_scope', { spaceId, scopeId }).then(unwrap),
    ...NAMED_COMPONENT_TYPES.map((type) => loadMatches(spaceId, scopeId, type)),
  ]);
  return joinEntryComponents(entries, matches.flat());
};

export const loadPresetEntries = async (spaceId: string, scopeId: string): Promise<ScopeEntry[]> =>
  entriesFromMatches(await loadMatches(spaceId, scopeId, ROLL_COMPONENT_TYPE));
