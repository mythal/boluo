import { COUNTER_COMPONENT_TYPE } from '@boluo/components/counter';
import { readRollPayload, ROLL_COMPONENT_TYPE } from '@boluo/components/roll';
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
  type UsablePreset,
} from '@boluo/interpreter';
import { sortEntries } from '../entries/metadata';
import type { ScopeEntry } from '../entries/scope-entries';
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

export const availablePresets = (
  characterEntries: readonly ScopeEntry[],
  spacePresets: readonly ScopeEntry[],
): UsablePreset[] => {
  const presets = buildPresets(characterEntries, spacePresets);
  const listed = [...sortEntries(characterEntries), ...sortEntries(spacePresets)].flatMap(
    ({ key }) => lookupVariable(presets, key) ?? [],
  );
  return [...new Set(listed)].filter(isUsablePreset);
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
