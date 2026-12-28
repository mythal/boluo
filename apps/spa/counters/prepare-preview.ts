import {
  parse,
  parseModifiers,
  parseStateCommandSyntax,
  type ParseResult,
} from '@boluo/interpreter';
import type { ComposeCountersState, CommandIssue, CounterPreviewPreparation } from './types';
import { buildDraftNameEnv, neededSpacePresets } from './parse-env';
import { loadedEntries, type ScopeEntry } from '../entries/scope-entries';
import { prepareStateRoll } from '../script-rolls/state-changes';
import { toPresetCallIssue } from '../presets/lookup';
import type { SpacePresetsState } from '../presets/types';
import { stateKeysByDisplayName } from './suggest-states';
import { prepareStateCommand, stateCommandError } from './prepare-state-command';

export const prepareCounterPreview = (
  parsed: ParseResult,
  {
    source,
    editing,
    loadState,
  }: {
    source: string;
    editing: boolean;
    loadState: ComposeCountersState;
  },
): CounterPreviewPreparation => {
  if (parsed.text !== source) return { type: 'Pending', parsed };
  if (!parsed.stateCommand) {
    return loadState.type === 'Ready'
      ? prepareStateRoll(parsed, { ...loadState, editing, mode: 'preview' })
      : { type: 'NotApplicable', parsed };
  }
  const error = stateCommandError(parsed, editing, true);
  if (error) return { type: 'Error', parsed, error };
  if (loadState.type === 'Unavailable')
    return { type: 'Error', parsed, error: { type: 'MissingCharacter' } };
  if (loadState.type === 'Error') return { type: 'Error', parsed, error: { type: 'LoadFailed' } };
  if (loadState.type !== 'Ready') return { type: 'Pending', parsed };
  const prepared = prepareStateCommand(parsed, {
    scopeId: loadState.scopeId,
    entries: loadState.entries,
    mode: 'preview',
  });
  if (
    loadState.lastRefreshFailed &&
    prepared.type === 'Error' &&
    prepared.error.type !== 'InvalidName'
  ) {
    return { type: 'Error', parsed, error: { type: 'LoadFailed' } };
  }
  return prepared;
};

const resolvePresetIssue = (
  source: string,
  editing: boolean,
  loadState: ComposeCountersState,
  spacePresets: SpacePresetsState,
): CommandIssue | null => {
  if (loadState.type === 'Idle') return null;
  const entries = loadedEntries(loadState);
  const needed = neededSpacePresets(source, entries, spacePresets);
  if (needed?.type === 'Loading') return { type: 'LoadingPresets' };
  if (needed?.type === 'Error') return { type: 'PresetsLoadFailed' };
  const parsed = parse(source, {
    defaultDiceFace: 20,
    ...buildDraftNameEnv(loadState, spacePresets),
  });
  const { presetIssue } = parsed;
  if (presetIssue === undefined) {
    if (loadState.type !== 'Ready') return null;
    const prepared = prepareStateRoll(parsed, { ...loadState, editing, mode: 'preview' });
    if (prepared.type !== 'Error') return null;
    return loadState.canEdit === null ? { type: 'LoadingCounters' } : prepared.error;
  }
  // Fresh data may solve the issue, so let sending try again.
  if (loadState.type === 'Ready' && loadState.lastRefreshFailed) return { type: 'LoadFailed' };
  if (needed?.type === 'Ready' && needed.lastRefreshFailed) return { type: 'PresetsLoadFailed' };
  return toPresetCallIssue(presetIssue, loadState.type === 'Ready');
};

const findSimilarCounterIssue = (
  preparation: CounterPreviewPreparation,
  entries: readonly ScopeEntry[],
): CommandIssue | null => {
  if (preparation.type !== 'Ready' || !('plans' in preparation)) return null;
  const similar = preparation.plans.find(
    ({ change: { component } }) =>
      component.entryId === null && stateKeysByDisplayName(component.key, entries).length > 0,
  );
  return similar
    ? { type: 'NewCounterNamedLikeDisplayName', counterName: similar.change.component.key }
    : null;
};

export const resolveCommandIssue = (
  source: string,
  editing: boolean,
  loadState: ComposeCountersState,
  spacePresets: SpacePresetsState,
): CommandIssue | null => {
  const modifiers = parseModifiers(source);
  if (parseStateCommandSyntax(modifiers.rest, modifiers.text.length)) {
    const preparation = prepareCounterPreview(parse(source), { source, editing, loadState });
    if (preparation.type === 'Error') return preparation.error;
    if (preparation.type === 'Pending') return { type: 'LoadingCounters' };
    return loadState.type === 'Ready'
      ? findSimilarCounterIssue(preparation, loadState.entries)
      : null;
  }
  if (loadState.type === 'Loading') return { type: 'LoadingCounters' };
  if (loadState.type === 'Error') return { type: 'LoadFailed' };
  return resolvePresetIssue(source, editing, loadState, spacePresets);
};
