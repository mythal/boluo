import { useAtomValue, useStore, atom, type Atom } from 'jotai';
import { selectAtom } from 'jotai/utils';
import { useLayoutEffect, useMemo } from 'react';
import { parseModifiers, needsVariableEnvironment } from '@boluo/interpreter';
import { useScopeEntries } from '../entries/useScopeEntries';
import { useCharacterEditPermission } from '../characters/permissions';
import { useMember } from '../hooks/useMember';
import { resolveSpeakerMode, type SpeakerAttribution } from '../characters/resolveSpeaker';
import { usePortrayableCharacters } from '../hooks/usePortrayableCharacters';
import { shallowEqual } from '@boluo/utils/equal';
import type { ComposeState } from '../state/compose.reducer';

import type { Character } from '@boluo/api';
import type { AsTarget } from '@boluo/interpreter';
import { createCharacterDirectory, resolveCharacterIdentifier } from '../characters/directory';
import type { ComposeCountersState, SpeakerCountersState } from './types';

const IDLE_COUNTERS_STATE: ComposeCountersState = { type: 'Idle' };
const LOADING_COUNTERS_STATE: SpeakerCountersState = { type: 'Loading' };
const ERROR_COUNTERS_STATE: SpeakerCountersState = { type: 'Error' };
const UNAVAILABLE_COUNTERS_STATE: SpeakerCountersState = { type: 'Unavailable' };

export interface ComposeTargetInputs {
  asTarget: AsTarget | null;
  parsedInGame: boolean | null;
  originalMessageAttribution: ComposeState['originalMessageAttribution'];
}

const areAsTargetsEqual = (a: AsTarget | null, b: AsTarget | null): boolean =>
  a === b || (a != null && b != null && shallowEqual(a, b));

type ComposeCounterInputs = Pick<ComposeState, 'source' | 'originalMessageAttribution'>;

const selectComposeCounterInputs = ({
  source,
  originalMessageAttribution,
}: ComposeState): ComposeCounterInputs => ({ source, originalMessageAttribution });

export const selectComposeTargetInputs = (state: ComposeCounterInputs): ComposeTargetInputs => {
  const modifiers = parseModifiers(state.source);
  return {
    asTarget: modifiers.asTarget,
    parsedInGame: modifiers.inGame ? modifiers.inGame.inGame : null,
    originalMessageAttribution: state.originalMessageAttribution,
  };
};

export const areComposeTargetInputsEqual = (
  a: ComposeTargetInputs,
  b: ComposeTargetInputs,
): boolean =>
  a.parsedInGame === b.parsedInGame &&
  a.originalMessageAttribution === b.originalMessageAttribution &&
  areAsTargetsEqual(a.asTarget, b.asTarget);

// An explicit .as @ selects the channel character even when editing another character's message.
export const resolveCounterTarget = ({
  target,
  channelCharacterId,
  originalMessageAttribution,
  defaultInGame,
  parsedInGame,
  characters,
}: {
  target: AsTarget | null;
  channelCharacterId: string | null;
  originalMessageAttribution?: Pick<SpeakerAttribution, 'characterId' | 'inGame'>;
  defaultInGame: boolean;
  parsedInGame: boolean | null;
  characters: readonly Character[];
}): { hasTarget: boolean; character: Character | undefined } => {
  if (target?.type === 'TemporaryName') return { hasTarget: false, character: undefined };
  if (target?.type === 'CharacterReference') {
    return {
      hasTarget: true,
      character:
        resolveCharacterIdentifier(target.identifier, createCharacterDirectory(characters)) ??
        undefined,
    };
  }
  const { usesOriginalMessageAttribution } = resolveSpeakerMode({
    defaultInGame,
    parsedInGame,
    asTarget: target,
    originalMessageAttribution,
  });
  const id = usesOriginalMessageAttribution
    ? originalMessageAttribution?.characterId
    : channelCharacterId;
  return {
    hasTarget: id != null,
    character: characters.find((character) => character.id === id && character.archivedAt == null),
  };
};

export interface CounterQuerySnapshot {
  defaultInGame: boolean;
  channelCharacterId: string | null;
  characters: readonly Character[] | undefined;
  hasCharacterError: boolean;
  scope: { scopeId: string; state: SpeakerCountersState } | null;
}

/** The entries of the character that the draft speaks as, whether the draft uses them or not. */
export const resolveSpeakerCountersState = (
  compose: ComposeCounterInputs,
  snapshot: CounterQuerySnapshot,
): SpeakerCountersState => {
  const targetInputs = selectComposeTargetInputs(compose);
  const { hasTarget, character } = resolveCounterTarget({
    target: targetInputs.asTarget,
    channelCharacterId: snapshot.channelCharacterId,
    originalMessageAttribution: targetInputs.originalMessageAttribution,
    defaultInGame: snapshot.defaultInGame,
    parsedInGame: targetInputs.parsedInGame,
    characters: snapshot.characters ?? [],
  });
  if (!hasTarget) return UNAVAILABLE_COUNTERS_STATE;
  if (snapshot.characters == null) {
    return snapshot.hasCharacterError ? ERROR_COUNTERS_STATE : LOADING_COUNTERS_STATE;
  }
  if (!character) return UNAVAILABLE_COUNTERS_STATE;
  if (snapshot.scope?.scopeId !== character.scopeId) return LOADING_COUNTERS_STATE;
  return snapshot.scope.state;
};

export const resolveComposeCountersState = (
  compose: ComposeCounterInputs,
  snapshot: CounterQuerySnapshot,
): ComposeCountersState =>
  needsVariableEnvironment(compose.source)
    ? resolveSpeakerCountersState(compose, snapshot)
    : IDLE_COUNTERS_STATE;

const EMPTY_QUERY_SNAPSHOT: CounterQuerySnapshot = {
  defaultInGame: false,
  channelCharacterId: null,
  characters: undefined,
  hasCharacterError: false,
  scope: null,
};

export interface ComposeCountersAtoms {
  countersStateAtom: Atom<ComposeCountersState>;
  speakerCountersAtom: Atom<SpeakerCountersState>;
}

export const useComposeCountersAtoms = (
  composeAtom: Atom<ComposeState>,
  defaultInGame: boolean,
): ComposeCountersAtoms => {
  const member = useMember();
  const { characters, error: characterError } = usePortrayableCharacters(member?.space.spaceId);
  const targetInputsAtom = useMemo(
    () => selectAtom(composeAtom, selectComposeTargetInputs, areComposeTargetInputsEqual),
    [composeAtom],
  );
  const store = useStore();
  const targetInputs = useAtomValue(targetInputsAtom);
  const channelCharacterId = member?.channel.characterId ?? null;
  const { character } = useMemo(
    () =>
      resolveCounterTarget({
        target: targetInputs.asTarget,
        channelCharacterId,
        originalMessageAttribution: targetInputs.originalMessageAttribution,
        defaultInGame,
        parsedInGame: targetInputs.parsedInGame,
        characters: characters ?? [],
      }),
    [targetInputs, channelCharacterId, defaultInGame, characters],
  );
  const targetScopeId = character?.scopeId;
  const {
    data: entries,
    error: entriesError,
    isValidating,
  } = useScopeEntries(member?.space.spaceId, targetScopeId);
  const canEdit = useCharacterEditPermission(character);
  const hasScopeError = entriesError != null;
  const scope = useMemo((): CounterQuerySnapshot['scope'] => {
    if (targetScopeId == null) return null;
    if (entries != null) {
      return {
        scopeId: targetScopeId,
        state: {
          type: 'Ready',
          scopeId: targetScopeId,
          entries,
          canEdit,
          isRefreshing: isValidating,
          lastRefreshFailed: hasScopeError,
        },
      };
    }
    return {
      scopeId: targetScopeId,
      state: hasScopeError ? ERROR_COUNTERS_STATE : LOADING_COUNTERS_STATE,
    };
  }, [targetScopeId, entries, canEdit, isValidating, hasScopeError]);
  const snapshot = useMemo(
    (): CounterQuerySnapshot => ({
      defaultInGame,
      channelCharacterId,
      characters,
      hasCharacterError: characterError != null,
      scope,
    }),
    [defaultInGame, channelCharacterId, characters, characterError, scope],
  );
  const snapshotAtom = useMemo(() => atom<CounterQuerySnapshot>(EMPTY_QUERY_SNAPSHOT), []);
  // Caret, focus and media changes should not trigger another variable probe.
  const counterInputsAtom = useMemo(
    () => selectAtom(composeAtom, selectComposeCounterInputs, shallowEqual),
    [composeAtom],
  );
  const atoms = useMemo(
    (): ComposeCountersAtoms => ({
      countersStateAtom: atom((get) =>
        resolveComposeCountersState(get(counterInputsAtom), get(snapshotAtom)),
      ),
      speakerCountersAtom: atom((get) =>
        resolveSpeakerCountersState(get(counterInputsAtom), get(snapshotAtom)),
      ),
    }),
    [counterInputsAtom, snapshotAtom],
  );
  useLayoutEffect(() => {
    store.set(snapshotAtom, snapshot);
  }, [store, snapshotAtom, snapshot]);
  return atoms;
};
