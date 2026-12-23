import {
  parse,
  parseModifiers,
  parseStateCommandSyntax,
  type ParseResult,
} from '@boluo/interpreter';
import type { ComposeCountersState, CounterIssue, CounterPreviewPreparation } from './types';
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
  if (!parsed.stateCommand) return { type: 'NotApplicable', parsed };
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

export const resolveCounterIssue = (
  source: string,
  editing: boolean,
  loadState: ComposeCountersState,
): CounterIssue | null => {
  const modifiers = parseModifiers(source);
  if (parseStateCommandSyntax(modifiers.rest, modifiers.text.length)) {
    const preparation = prepareCounterPreview(parse(source), { source, editing, loadState });
    if (preparation.type === 'Error') return preparation.error;
    if (preparation.type === 'Pending') return { type: 'LoadingCounters' };
    return null;
  }
  if (loadState.type === 'Loading') return { type: 'LoadingCounters' };
  if (loadState.type === 'Error') return { type: 'LoadFailed' };
  return null;
};
