import { COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';
import { readRollPayload, ROLL_COMPONENT_TYPE, type RollData } from '@boluo/components/roll';
import {
  buildVariables,
  findByVariableName,
  isUsablePreset,
  lookupVariable,
  type MessageParseEnv,
  type Preset,
  presetCallNames,
  type PresetIssue,
  type Presets,
  type Variables,
} from '@boluo/interpreter';
import { buildVariableEnv } from '../counters/operations';
import { entryLabel, sortEntries } from '../entries/metadata';
import type { ScopeEntry } from '../entries/scope-entries';
import { presetCommandName } from './command';
import type { PresetCallIssue } from './types';

const isStateOrPreset = ({ components }: ScopeEntry): boolean =>
  components[COUNTER_COMPONENT_TYPE] != null || components[ROLL_COMPONENT_TYPE] != null;

export const buildPresets = (
  characterEntries: readonly ScopeEntry[],
  spacePresets: readonly ScopeEntry[],
): Presets =>
  buildVariables(
    [...characterEntries.filter(isStateOrPreset), ...spacePresets],
    ({ key, components }): Preset | undefined => {
      const roll = components[ROLL_COMPONENT_TYPE];
      return roll && { name: key, data: readRollPayload(roll) };
    },
  );

export interface PresetSuggestion {
  key: string;
  name: string;
  aliases: string[];
  command: string;
  data: RollData;
}

export interface CallablePresets {
  byName: Presets;
  variables: Variables;
  suggestions: readonly PresetSuggestion[];
  /** Whether presets may be missing because they are loading or failed to load. */
  isIncomplete: boolean;
}

export const readCallablePresets = (
  characterEntries: readonly ScopeEntry[],
  spacePresets: readonly ScopeEntry[],
): Omit<CallablePresets, 'isIncomplete'> => {
  const byName = buildPresets(characterEntries, spacePresets);
  const listed = new Set<Preset>();
  const suggestions = [...sortEntries(characterEntries), ...sortEntries(spacePresets)].flatMap(
    (entry): PresetSuggestion[] => {
      if (entry.components[ROLL_COMPONENT_TYPE] == null) return [];
      const preset = lookupVariable(byName, entry.key);
      if (preset == null || listed.has(preset)) return [];
      listed.add(preset);
      if (!isUsablePreset(preset)) return [];
      return [
        {
          key: entry.key,
          name: entryLabel(entry),
          aliases: entry.aliases.filter((alias) => lookupVariable(byName, alias) === preset),
          command: presetCommandName(entry.key, preset.data.params),
          data: preset.data,
        },
      ];
    },
  );
  return { byName, variables: buildVariableEnv(characterEntries), suggestions };
};

export const needsArguments = (presets: Presets, command: string): boolean => {
  const data = lookupVariable(presets, command)?.data;
  return data != null && data.params.length > 0;
};

export const needsSpacePresets = (
  source: string,
  characterEntries: readonly ScopeEntry[],
  characterEnv: Pick<MessageParseEnv, 'variables' | 'presets'>,
): boolean =>
  presetCallNames(source, characterEnv).some((name) => {
    const entry = findByVariableName(characterEntries, name);
    return entry === undefined || !isStateOrPreset(entry);
  });

export const toPresetCallIssue = (issue: PresetIssue, hasCharacter: boolean): PresetCallIssue =>
  issue.type === 'MissingPresetState' && !hasCharacter
    ? { type: 'PresetNeedsCharacter', preset: issue.preset, state: issue.state }
    : issue;
