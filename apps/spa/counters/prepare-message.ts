import type { PreparedCounterMessage, EntryMaybeCounter } from './types';
import type { Character } from '@boluo/api';
import { needsVariableEnvironment, parse } from '@boluo/interpreter';
import { buildVariableEnv } from './operations';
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
                resolve: (freshEntries) => {
                  if (freshEntries == null) return prepared.plans.map(({ operation }) => operation);
                  const retried = prepareStateCommand(parsed, {
                    mode: 'message',
                    scopeId: character.scopeId,
                    entries: freshEntries,
                  });
                  return retried.type === 'Ready'
                    ? retried.plans.map(({ operation }) => operation)
                    : null;
                },
              },
      };
    case 'Error':
      return prepared;
    case 'NotApplicable':
      return { type: 'Ready', parsed, batch: null };
  }
};
