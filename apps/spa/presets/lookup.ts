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
  readVariable,
  type Variables,
} from '@boluo/interpreter';
import { buildVariableEnv } from '../counters/operations';
import { entryLabel, sortEntries } from '../entries/metadata';
import type { ScopeEntry } from '../entries/scope-entries';
import { canStartPresetCommand, presetCommandName } from './command';
import type { PresetCallIssue } from './types';

const hasPreset = ({ components }: ScopeEntry): boolean => components[ROLL_COMPONENT_TYPE] != null;

const toPresetEntry = (entry: ScopeEntry, yieldsToState: boolean) => {
  const roll = entry.components[ROLL_COMPONENT_TYPE];
  if (roll == null) return [];
  const preset: Preset = {
    name: entry.key,
    data: readRollPayload(roll),
    ...(yieldsToState ? { yieldsToState: true } : {}),
  };
  return [{ key: entry.key, aliases: entry.aliases, preset }];
};

export const buildPresets = (
  characterEntries: readonly ScopeEntry[],
  spacePresets: readonly ScopeEntry[],
): Presets =>
  buildVariables(
    [
      ...characterEntries.flatMap((entry) => toPresetEntry(entry, false)),
      ...spacePresets.flatMap((entry) => toPresetEntry(entry, true)),
    ],
    ({ preset }) => preset,
  );

export type PresetInlineCall = 'any' | 'braces-only' | 'none';

export interface PresetSuggestion {
  key: string;
  name: string;
  aliases: string[];
  command: string;
  inlineCall: PresetInlineCall;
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
  const variables = buildVariableEnv(characterEntries);
  const listed = new Set<Preset>();
  const suggestions = [...sortEntries(characterEntries), ...sortEntries(spacePresets)].flatMap(
    (entry): PresetSuggestion[] => {
      if (!hasPreset(entry)) return [];
      const preset = lookupVariable(byName, entry.key);
      if (preset == null || listed.has(preset)) return [];
      listed.add(preset);
      if (!isUsablePreset(preset)) return [];
      const command = presetCommandName(entry.key, preset.data.params);
      const isShadowedByState =
        preset.yieldsToState === true && readVariable(variables, entry.key) !== undefined;
      if (isShadowedByState && command.startsWith('.r ')) return [];
      const inlineCall: PresetInlineCall = !isShadowedByState
        ? 'any'
        : preset.data.params.length > 0
          ? 'braces-only'
          : 'none';
      return [
        {
          key: entry.key,
          name: entryLabel(entry),
          aliases: entry.aliases.filter((alias) => lookupVariable(byName, alias) === preset),
          command,
          inlineCall,
          data: preset.data,
        },
      ];
    },
  );
  return { byName, variables, suggestions };
};

export const insertablePresets = (
  suggestions: readonly PresetSuggestion[],
  source: string,
): readonly PresetSuggestion[] =>
  canStartPresetCommand(source)
    ? suggestions
    : suggestions.filter(({ inlineCall }) => inlineCall !== 'none');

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
    return entry === undefined || !hasPreset(entry);
  });

export const toPresetCallIssue = (issue: PresetIssue, hasCharacter: boolean): PresetCallIssue =>
  issue.type === 'MissingPresetState' && !hasCharacter
    ? { type: 'PresetNeedsCharacter', preset: issue.preset, state: issue.state }
    : issue;
