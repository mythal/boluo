import type { MessageParseEnv } from '@boluo/interpreter';
import { loadedEntries, type ScopeEntry } from '../entries/scope-entries';
import { buildPresets, needsSpacePresets } from '../presets/lookup';
import type { SpacePresetsState } from '../presets/types';
import { buildVariableEnv } from './operations';
import type { ComposeCountersState } from './types';

type NameEnv = Pick<MessageParseEnv, 'variables' | 'presets'>;

export const buildNameEnv = (
  characterEntries: readonly ScopeEntry[],
  spacePresets: readonly ScopeEntry[],
): NameEnv => ({
  variables: buildVariableEnv(characterEntries),
  presets: buildPresets(characterEntries, spacePresets),
});

export const buildDraftNameEnv = (
  counters: ComposeCountersState,
  spacePresets: SpacePresetsState,
): NameEnv =>
  counters.type === 'Idle'
    ? {}
    : buildNameEnv(loadedEntries(counters), loadedEntries(spacePresets));

/** Null if no name in the source can belong to a Space preset. */
export const neededSpacePresets = (
  source: string,
  characterEntries: readonly ScopeEntry[],
  spacePresets: SpacePresetsState,
): SpacePresetsState | null =>
  needsSpacePresets(source, characterEntries, buildNameEnv(characterEntries, []))
    ? spacePresets
    : null;
