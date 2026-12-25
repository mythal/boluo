import type { PreparedCounterBatch, PreparedCounterMessage } from './types';
import type { Character, EntryBatchOperation } from '@boluo/api';
import { loadedEntries, type ScopeEntry } from '../entries/scope-entries';
import { toPresetCallIssue } from '../presets/lookup';
import type { SpacePresetsState } from '../presets/types';
import {
  isTextWithoutNames,
  lookupVariable,
  mayChangeStates,
  needsVariableEnvironment,
  parse,
  type ParseResult,
  presetCallNames,
  type ScriptNode,
} from '@boluo/interpreter';
import type { ScriptOutcome } from '@boluo/interpreter/script';
import type { MissingPart } from '../script-rolls/runner';
import { rolledScripts } from '../script-rolls/evaluate';
import { hasStateRoll, prepareStateRoll, toAssignments } from '../script-rolls/state-changes';
import { buildNameEnv, neededSpacePresets } from './parse-env';
import { canRepeatCommand, type MutatingCommand, planCommand } from './operations';
import { prepareStateCommand, stateCommandError } from './prepare-state-command';

const mustLoad = (needed: SpacePresetsState | null): boolean =>
  needed !== null && (needed.type !== 'Ready' || needed.isRefreshing || needed.lastRefreshFailed);

/** If names cannot be loaded, text that only looks like a call is still sent. */
const canSendAsText = (
  source: string,
  knownEntries: readonly ScopeEntry[],
  knownPresets: readonly ScopeEntry[],
): boolean => {
  if (!isTextWithoutNames(source)) return false;
  const { variables = {}, presets = {} } = buildNameEnv(knownEntries, knownPresets);
  return presetCallNames(source).every(
    (name) =>
      lookupVariable(variables, name) === undefined && lookupVariable(presets, name) === undefined,
  );
};

export interface ScriptAccess {
  prepare: (scriptAssetId: string) => Promise<MissingPart | null>;
  run: (node: ScriptNode) => Promise<ScriptOutcome>;
}

const planOperations = (
  scopeId: string,
  command: MutatingCommand,
  original: readonly ScopeEntry[],
  latest: readonly ScopeEntry[],
  sent?: Parameters<typeof planCommand>[3],
): EntryBatchOperation[] | null => {
  if (!canRepeatCommand(command, original, latest)) return null;
  const planned = planCommand(scopeId, command, latest, sent);
  if (!planned.isOk) return null;
  const operations = planned.some.plans.map(({ operation }) => operation);
  return operations.every((operation) => operation !== null) ? operations : null;
};

const scriptBatch = (
  parsed: ParseResult,
  spaceId: string,
  scopeId: string,
  entries: readonly ScopeEntry[],
  scripts: ScriptAccess,
): PreparedCounterBatch => {
  let running: Promise<ScriptOutcome> | null = null;
  const resolve: PreparedCounterBatch['resolve'] = async (seed, latestEntries = entries) => {
    const node = rolledScripts(parsed.entities, seed).find(mayChangeStates);
    if (!node) return null;
    // Trying again after a conflict must not run the script again.
    running ??= scripts.run(node);
    const outcome = await running;
    if (outcome.type === 'Failed') return [];
    if (outcome.type !== 'Done') return null;
    const [first, ...rest] = toAssignments(outcome.changes);
    if (!first) return [];
    const command: MutatingCommand = { type: 'Update', assignments: [first, ...rest] };
    return planOperations(scopeId, command, entries, latestEntries);
  };
  return { spaceId, scopeId, resolve };
};

export const prepareCounterMessage = async ({
  source,
  editing,
  spaceId,
  character,
  defaultDiceFace,
  cachedEntries,
  staleEntries,
  loadEntries,
  spacePresets,
  loadSpacePresets,
  loadCanEdit,
  scripts,
}: {
  source: string;
  editing: boolean;
  spaceId: string;
  character: Pick<Character, 'scopeId'> | 'LoadFailed' | undefined;
  defaultDiceFace: number;
  cachedEntries?: readonly ScopeEntry[];
  loadEntries: (spaceId: string, scopeId: string) => Promise<ScopeEntry[]>;
  /** May be out of date. They only tell whether the source is plain text if loading fails. */
  staleEntries?: readonly ScopeEntry[];
  spacePresets: SpacePresetsState;
  /** Only called if a name in the source may be a Space preset. */
  loadSpacePresets: () => Promise<readonly ScopeEntry[]>;
  /**
   * Whether the user can edit the character. Null if it cannot be told.
   * Only called if the message may change states.
   */
  loadCanEdit: () => Promise<boolean | null>;
  scripts: ScriptAccess;
}): Promise<PreparedCounterMessage> => {
  const initial = parse(source, { defaultDiceFace });
  const error = stateCommandError(initial, editing, character != null);
  if (error) return { type: 'Error', error };
  if (!needsVariableEnvironment(source)) return { type: 'Ready', parsed: initial, batch: null };
  const knownPresets = loadedEntries(spacePresets);
  if (character === 'LoadFailed') {
    let presets = knownPresets;
    if (mustLoad(neededSpacePresets(source, [], spacePresets))) {
      presets = await loadSpacePresets().catch(() => knownPresets);
    }
    // The character could replace a Space preset, so rolling that one could be wrong.
    return canSendAsText(source, [], presets)
      ? { type: 'Ready', parsed: initial, batch: null }
      : { type: 'Error', error: { type: 'LoadFailed' } };
  }
  let entries: readonly ScopeEntry[] = [];
  if (character && !initial.stateCommand && cachedEntries != null) {
    entries = cachedEntries;
  } else if (character) {
    try {
      entries = await loadEntries(spaceId, character.scopeId);
    } catch {
      return canSendAsText(source, staleEntries ?? [], knownPresets)
        ? { type: 'Ready', parsed: initial, batch: null }
        : { type: 'Error', error: { type: 'LoadFailed' } };
    }
  }
  if (!character || !initial.stateCommand) {
    const needed = neededSpacePresets(source, entries, spacePresets);
    let presets = loadedEntries(needed);
    if (mustLoad(needed)) {
      try {
        presets = await loadSpacePresets();
      } catch {
        if (!canSendAsText(source, [], knownPresets)) {
          return { type: 'Error', error: { type: 'PresetsLoadFailed' } };
        }
      }
    }
    const parsed = parse(source, { defaultDiceFace, ...buildNameEnv(entries, presets) });
    if (parsed.presetIssue) {
      const hasCharacter = character != null;
      return { type: 'Error', error: toPresetCallIssue(parsed.presetIssue, hasCharacter) };
    }
    if (!character) return { type: 'Ready', parsed, batch: null };
    const { scopeId } = character;
    const prepared = prepareStateRoll(parsed, {
      editing,
      canEdit: !editing && hasStateRoll(parsed.entities) ? await loadCanEdit() : null,
      scopeId,
      entries,
      mode: 'message',
    });
    if (prepared.type === 'Error') return { type: 'Error', error: prepared.error };
    if (prepared.type === 'NotApplicable') return { type: 'Ready', parsed, batch: null };
    const { name: preset, scriptAssetId } = prepared.stateRoll;
    // Load everything first, or the message could be sent without a way to apply its changes.
    const missing = await scripts.prepare(scriptAssetId);
    if (missing) {
      return { type: 'Error', error: { type: 'PresetUnavailable', preset, reason: missing } };
    }
    return {
      type: 'Ready',
      parsed: prepared.parsed,
      batch: scriptBatch(parsed, spaceId, scopeId, entries, scripts),
    };
  }
  const prepared = prepareStateCommand(initial, {
    mode: 'message',
    scopeId: character.scopeId,
    entries,
  });
  const command = initial.stateCommand.command;
  switch (prepared.type) {
    case 'Ready':
      return {
        type: 'Ready',
        parsed: prepared.parsed,
        batch:
          command == null || command.type === 'Show'
            ? null
            : {
                spaceId,
                scopeId: character.scopeId,
                resolve: (seed, latestEntries = entries) => {
                  const sent = { formulas: prepared.shownFormulas, seed };
                  const { scopeId } = character;
                  return Promise.resolve(
                    planOperations(scopeId, command, entries, latestEntries, sent),
                  );
                },
              },
      };
    case 'Error':
      return prepared;
    case 'NotApplicable':
      return { type: 'Ready', parsed: initial, batch: null };
  }
};
