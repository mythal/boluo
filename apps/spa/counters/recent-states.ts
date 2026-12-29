import { findByVariableName, formulaVariables, type ParseResult } from '@boluo/interpreter';
import type { ScopeEntry } from '../entries/scope-entries';
import { createRecentIdsAtomFamily } from '../state/recent-ids';
import { readStates } from './stateCompletion';

/** By key, so that characters with the same states share the order. */
export const recentStateKeysAtomFamily = createRecentIdsAtomFamily('boluo:recent-states');

export const usedNames = ({ stateCommand, entities }: ParseResult): string[] => {
  const command = stateCommand?.command;
  if (command == null) {
    return entities.flatMap((entity) =>
      entity.type === 'Expr' ? formulaVariables(entity.node) : [],
    );
  }
  return command.type === 'Update'
    ? command.assignments.flatMap(({ name, expr }) => [name, ...formulaVariables(expr)])
    : (command.names ?? []);
};

/** In the order they are written. */
export const usedStateKeys = (parsed: ParseResult, entries: readonly ScopeEntry[]): string[] => {
  const states = readStates(entries);
  return [
    ...new Set(usedNames(parsed).flatMap((name) => findByVariableName(states, name)?.key ?? [])),
  ];
};
