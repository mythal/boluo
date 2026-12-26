import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character } from '@boluo/api';
import { parseModifiers } from '@boluo/interpreter';
import { makeInitialComposeState } from '../state/compose.reducer';
import {
  areComposeTargetInputsEqual,
  resolveComposeCountersState,
  resolveCounterTarget,
  resolveSpeakerCountersState,
  selectComposeTargetInputs,
  type CounterQuerySnapshot,
} from './useComposeCountersAtom';

const character: Character = {
  id: 'current',
  name: '暁美ほむら',
  key: 'homura',
  aliases: [],
  description: '',
  color: '',
  spaceId: 'space',
  scopeId: 'current-scope',
  ownerId: null,
  accessPolicy: 'PUBLIC',
  accessChannelId: null,
  scopeVersion: '',
  archivedAt: null,
  tags: [],
  created: '',
  modified: '',
  version: '',
};
const original = { ...character, id: 'original', key: 'madoka', scopeId: 'original-scope' };
const resolve = (source: string, originalCharacterId?: string | null, originalInGame = true) => {
  const modifiers = parseModifiers(source);
  return resolveCounterTarget({
    target: modifiers.asTarget,
    channelCharacterId: character.id,
    originalMessageAttribution:
      originalCharacterId === undefined
        ? undefined
        : { characterId: originalCharacterId, inGame: originalInGame },
    defaultInGame: true,
    parsedInGame: modifiers.inGame ? modifiers.inGame.inGame : null,
    characters: [character, original],
  });
};

test('editing inherits the original character until an explicit target overrides it', () => {
  assert.equal(resolve('.r hp').character, character);
  assert.equal(resolve('.r hp', original.id).character, original);
  assert.equal(resolve('.as @; .r hp', original.id).character, character);
  assert.equal(resolve('.as @madoka; .r hp').character, original);
  assert.equal(resolve('.as @; .r hp', null).character, character);
});

test('a custom name has no counter target, while an unresolved reference still needs one', () => {
  assert.deepEqual(resolve('.as Narrator; .r hp'), { hasTarget: false, character: undefined });
  assert.deepEqual(resolve('.r hp', null), { hasTarget: false, character: undefined });
  assert.deepEqual(resolve('.as @missing; .r hp'), { hasTarget: true, character: undefined });
});

test('changing the edited message mode uses the channel counter target instead of the original attribution', () => {
  assert.equal(resolve('.in .r hp', null, false).character, character);
  assert.equal(resolve('.r hp', null, false).hasTarget, false);
  assert.equal(resolve('.out .r hp', null, false).hasTarget, false);
  assert.equal(resolve('.in .r hp', original.id, true).character, original);
  assert.equal(resolve('.out .r hp', original.id, true).character, character);
});

test('target input equality ignores non-modifier edits and detects target or attribution changes', () => {
  const base = makeInitialComposeState();
  const a = selectComposeTargetInputs({ ...base, source: 'hello' });
  const b = selectComposeTargetInputs({ ...base, source: '.ra 侦查' });
  assert.equal(areComposeTargetInputsEqual(a, b), true);

  const asMadoka1 = selectComposeTargetInputs({ ...base, source: '.as @madoka; .r hp' });
  const asMadoka2 = selectComposeTargetInputs({ ...base, source: '.as @madoka; .ra 侦查' });
  assert.equal(areComposeTargetInputsEqual(asMadoka1, asMadoka2), true);

  const asHomura = selectComposeTargetInputs({ ...base, source: '.as @homura; .ra 侦查' });
  assert.equal(areComposeTargetInputsEqual(asMadoka1, asHomura), false);

  const outGame = selectComposeTargetInputs({ ...base, source: '.out .ra 侦查' });
  assert.equal(areComposeTargetInputsEqual(b, outGame), false);

  const editing = selectComposeTargetInputs({
    ...base,
    source: '.ra 侦查',
    originalMessageAttribution: {
      name: 'Madoka',
      characterId: original.id,
      portraitId: null,
      inGame: true,
      color: '',
    },
  });
  assert.equal(areComposeTargetInputsEqual(b, editing), false);
});

test('resolveComposeCountersState reflects preloaded data synchronously and guards scope switches', () => {
  const readyState = {
    type: 'Ready' as const,
    scopeId: character.scopeId,
    entries: [],
    canEdit: true,
    isRefreshing: false,
    lastRefreshFailed: false,
  };
  const snapshot: CounterQuerySnapshot = {
    defaultInGame: true,
    channelCharacterId: character.id,
    characters: [character, original],
    hasCharacterError: false,
    scope: {
      scopeId: character.scopeId,
      state: readyState,
    },
  };

  assert.deepEqual(resolveComposeCountersState({ source: '' }, snapshot), { type: 'Idle' });
  assert.equal(resolveComposeCountersState({ source: '.ra hp' }, snapshot), readyState);
  // The dice menu lists the presets of the character before anything is typed.
  for (const source of ['', 'plain text', '.r 1d6']) {
    assert.equal(resolveSpeakerCountersState({ source }, snapshot), readyState);
  }
  assert.deepEqual(resolveSpeakerCountersState({ source: '.as Narrator; hello' }, snapshot), {
    type: 'Unavailable',
  });
  assert.deepEqual(resolveComposeCountersState({ source: '.as @madoka; .ra hp' }, snapshot), {
    type: 'Loading',
  });

  const erroredSnapshot: CounterQuerySnapshot = {
    ...snapshot,
    scope: {
      scopeId: character.scopeId,
      state: { type: 'Error' },
    },
  };
  assert.deepEqual(resolveComposeCountersState({ source: 'plain text' }, erroredSnapshot), {
    type: 'Idle',
  });
  assert.deepEqual(resolveComposeCountersState({ source: '.ra hp' }, erroredSnapshot), {
    type: 'Error',
  });
});
