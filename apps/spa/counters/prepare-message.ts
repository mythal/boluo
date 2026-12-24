import type { PreparedCounterMessage, EntryMaybeCounter } from './types';
import type { Character } from '@boluo/api';
import { needsVariableEnvironment, parse } from '@boluo/interpreter';
import { buildVariableEnv, planCounterRemovals, planCounterUpdates } from './operations';
import { prepareStateCommand, stateCommandError } from './prepare-state-command';

export const prepareCounterMessage = async ({
  source,
  editing,
  spaceId,
  character,
  defaultDiceFace,
  cachedEntries,
  loadEntries,
}: {
  source: string;
  editing: boolean;
  spaceId: string;
  character: Pick<Character, 'scopeId'> | undefined;
  defaultDiceFace: number;
  cachedEntries?: readonly EntryMaybeCounter[];
  loadEntries: (spaceId: string, scopeId: string) => Promise<EntryMaybeCounter[]>;
}): Promise<PreparedCounterMessage> => {
  const initial = parse(source, { defaultDiceFace });
  const error = stateCommandError(initial, editing, character != null);
  if (error) return { type: 'Error', error };
  if (!character || !needsVariableEnvironment(source))
    return { type: 'Ready', parsed: initial, batch: null };
  let entries: readonly EntryMaybeCounter[];
  if (!initial.stateCommand && cachedEntries != null) {
    entries = cachedEntries;
  } else {
    try {
      entries = await loadEntries(spaceId, character.scopeId);
    } catch {
      return { type: 'Error', error: { type: 'LoadFailed' } };
    }
  }
  const parsed = initial.stateCommand
    ? initial
    : parse(source, {
        defaultDiceFace,
        variables: buildVariableEnv(entries),
      });
  const prepared = prepareStateCommand(parsed, {
    mode: 'message',
    scopeId: character.scopeId,
    entries,
  });
  const command = parsed.stateCommand?.command;
  switch (prepared.type) {
    case 'Ready':
      return {
        type: 'Ready',
        parsed: prepared.parsed,
        batch:
          prepared.plans.length === 0
            ? null
            : {
                spaceId,
                scopeId: character.scopeId,
                resolve: (seed, latestEntries = entries) => {
                  const result =
                    command?.type === 'Remove'
                      ? planCounterRemovals(character.scopeId, command.names, latestEntries)
                      : command?.type === 'Update'
                        ? planCounterUpdates(
                            character.scopeId,
                            command.assignments,
                            latestEntries,
                            {
                              formulas: prepared.shownFormulas,
                              seed,
                            },
                          ).map(({ plans }) => plans)
                        : null;
                  return result?.isOk ? result.some.map(({ operation }) => operation) : null;
                },
              },
      };
    case 'Error':
      return prepared;
    case 'NotApplicable':
      return { type: 'Ready', parsed, batch: null };
  }
};
