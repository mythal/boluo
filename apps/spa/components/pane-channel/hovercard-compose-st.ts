import type { Character, EntryComponentMatch } from '@boluo/api';
import { readCounterPayload } from '@boluo/components/counter';
import {
  formatStAssignment,
  parse,
  parseModifiers,
  readLiteralAssignmentValue,
  type StateAssignment,
} from '@boluo/interpreter';
import { getShortestCharacterIdentifier } from '../../characters/directory';
import { resolveSpeakerMode } from '../../characters/resolveSpeaker';
import {
  applyCounterIntentOp,
  type CounterIntentOp,
  foldCounterIntentOp,
} from '../../counters/intent';
import { findCounterEntry } from '../../counters/operations';
import { resolveCounterTarget } from '../../counters/useComposeCountersAtom';
import { type ComposeState } from '../../state/compose.reducer';

export type StagedEntryOperation = CounterIntentOp & {
  nextValue: number;
  identifier: string;
};

const toIntentOp = (assignment: StateAssignment): CounterIntentOp | null => {
  const value = readLiteralAssignmentValue(assignment);
  if (value == null) return null;
  return assignment.type === 'Set'
    ? { mode: 'set', value, max: assignment.max }
    : { mode: 'adjust', delta: value };
};

export type HovercardComposeInspection =
  | {
      kind: 'matched-update';
      modifierPrefix: string;
      stagedByEntryId: Map<string, StagedEntryOperation>;
      entryOrder: string[];
      extraAssignments: Array<{ name: string; op: CounterIntentOp }>;
    }
  | {
      kind: 'matched-prefix-or-invalid-st';
      modifierPrefix: string;
      stagedByEntryId: Map<string, StagedEntryOperation>;
    }
  | {
      kind: 'empty' | 'other-draft';
      stagedByEntryId: Map<string, StagedEntryOperation>;
    };

export interface StageCommandActionPlan {
  source: string;
  stashDraft: boolean;
  ensureEmptyRestore: boolean;
}

export const inspectComposeForCharacter = ({
  compose,
  character,
  channelCharacterId,
  defaultInGame,
  characters,
  entries,
}: {
  compose: Pick<ComposeState, 'source' | 'edit' | 'media' | 'originalMessageAttribution'>;
  character: Pick<Character, 'id'>;
  channelCharacterId: string | null;
  defaultInGame: boolean;
  characters: readonly Character[];
  entries: readonly EntryComponentMatch[];
}): HovercardComposeInspection => {
  if (compose.edit != null || compose.media != null) {
    return { kind: 'other-draft', stagedByEntryId: new Map() };
  }
  if (compose.source.trim() === '') {
    return { kind: 'empty', stagedByEntryId: new Map() };
  }

  const parsed = parse(compose.source);
  const { inGame } = resolveSpeakerMode({
    defaultInGame,
    parsedInGame: parsed.inGame,
    asTarget: parsed.asTarget,
  });
  const target = resolveCounterTarget({
    target: parsed.asTarget,
    channelCharacterId,
    originalMessageAttribution: compose.originalMessageAttribution,
    defaultInGame,
    parsedInGame: parsed.inGame,
    characters,
  });

  if (inGame && target.character?.id === character.id) {
    const stateCommand = parsed.stateCommand;
    if (
      stateCommand != null &&
      stateCommand.diagnostic == null &&
      stateCommand.command.type === 'Update'
    ) {
      const modifierPrefix = compose.source.slice(0, stateCommand.prefix.start);
      const stagedByEntryId = new Map<string, StagedEntryOperation>();
      const entryOrder: string[] = [];
      const extraAssignments: Array<{ name: string; op: CounterIntentOp }> = [];

      for (const assignment of stateCommand.command.assignments) {
        const incoming = toIntentOp(assignment);
        // The steppers cannot edit a formula, so treat it like any other draft.
        if (incoming == null) return { kind: 'other-draft', stagedByEntryId: new Map() };
        const entry = findCounterEntry(entries, assignment.name);
        const counter = readCounterPayload(entry?.component);
        if (entry == null || counter == null) {
          extraAssignments.push({ name: assignment.name, op: incoming });
          continue;
        }
        const prev = stagedByEntryId.get(entry.id);
        const identifier = prev?.identifier ?? assignment.name;
        if (prev == null) {
          entryOrder.push(entry.id);
        }
        const op = foldCounterIntentOp(prev, incoming);
        stagedByEntryId.set(entry.id, {
          ...op,
          nextValue: applyCounterIntentOp(counter.value, op),
          identifier,
        });
      }

      return {
        kind: 'matched-update',
        modifierPrefix,
        stagedByEntryId,
        entryOrder,
        extraAssignments,
      };
    }

    const modifiers = parseModifiers(compose.source);
    if (modifiers.rest.trim() === '' || stateCommand != null) {
      const modifierPrefix =
        modifiers.rest.trim() === ''
          ? compose.source
          : compose.source.slice(0, stateCommand?.prefix.start ?? 0);
      return {
        kind: 'matched-prefix-or-invalid-st',
        modifierPrefix,
        stagedByEntryId: new Map(),
      };
    }
  }

  return { kind: 'other-draft', stagedByEntryId: new Map() };
};

export const buildNextCharacterStageAction = ({
  inspection,
  character,
  channelCharacterId,
  defaultInGame,
  entries,
  entryId,
  nextValue,
  isDelta,
}: {
  inspection: HovercardComposeInspection;
  character: Pick<Character, 'id' | 'key' | 'aliases'>;
  channelCharacterId: string | null;
  defaultInGame: boolean;
  entries: readonly EntryComponentMatch[];
  entryId: string;
  nextValue: number;
  isDelta: boolean;
}): StageCommandActionPlan => {
  const entry = entries.find((item) => item.id === entryId);
  const counter = readCounterPayload(entry?.component);
  if (entry == null || counter == null) {
    return { source: '', stashDraft: false, ensureEmptyRestore: false };
  }
  const baseValue = counter.value;

  const stagedByEntryId = new Map<string, StagedEntryOperation>(
    inspection.kind === 'matched-update' ? inspection.stagedByEntryId : [],
  );
  const entryOrder = inspection.kind === 'matched-update' ? [...inspection.entryOrder] : [];
  const extraAssignments =
    inspection.kind === 'matched-update' ? [...inspection.extraAssignments] : [];

  const prev = stagedByEntryId.get(entryId);
  const identifier = prev?.identifier ?? entry.key;

  const removeEntry = () => {
    stagedByEntryId.delete(entryId);
    const idx = entryOrder.indexOf(entryId);
    if (idx >= 0) entryOrder.splice(idx, 1);
  };

  const setEntry = (op: StagedEntryOperation) => {
    if (!stagedByEntryId.has(entryId)) {
      entryOrder.push(entryId);
    }
    stagedByEntryId.set(entryId, op);
  };

  const stagedMax = prev?.mode === 'set' ? prev.max : undefined;
  const hasStagedMaxChange = stagedMax !== undefined && stagedMax !== counter.max;
  if (nextValue === baseValue && !hasStagedMaxChange) {
    removeEntry();
  } else if (isDelta && prev?.mode !== 'set') {
    setEntry({ mode: 'adjust', delta: nextValue - baseValue, nextValue, identifier });
  } else {
    setEntry({ mode: 'set', value: nextValue, max: stagedMax, nextValue, identifier });
  }

  const serializedParts: string[] = [];
  for (const id of entryOrder) {
    const op = stagedByEntryId.get(id);
    if (op == null) continue;
    serializedParts.push(formatStAssignment(op.identifier, op));
  }
  for (const extra of extraAssignments) {
    serializedParts.push(formatStAssignment(extra.name, extra.op));
  }

  if (serializedParts.length === 0) {
    return { source: '', stashDraft: false, ensureEmptyRestore: false };
  }

  const requiredPrefix =
    character.id === channelCharacterId
      ? defaultInGame
        ? ''
        : '.in '
      : `.as @${getShortestCharacterIdentifier(character)}; `;

  let prefix: string;
  if (inspection.kind === 'matched-update' || inspection.kind === 'matched-prefix-or-invalid-st') {
    prefix =
      inspection.modifierPrefix.trim() === ''
        ? requiredPrefix
        : `${inspection.modifierPrefix.trimEnd()} `;
  } else {
    prefix = requiredPrefix;
  }

  return {
    source: `${prefix}.st ${serializedParts.join(' ')}`,
    stashDraft: inspection.kind === 'other-draft',
    ensureEmptyRestore: inspection.kind === 'empty' && prefix !== '',
  };
};
