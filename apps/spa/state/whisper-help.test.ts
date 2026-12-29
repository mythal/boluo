import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character, MemberWithUser } from '@boluo/api';
import { atom, createStore } from 'jotai';
import { atomWithReducer } from 'jotai/utils';
import { composeReducer, type ComposeState, makeInitialComposeState } from './compose.reducer';
import { createWhisperHelpAtoms } from './whisper-help';

test('the recipients of a sent message cannot be completed', () => {
  const store = createStore();
  const source = '.h @al';
  const composeAtom = atomWithReducer(
    {
      ...makeInitialComposeState(),
      source,
      range: [source.length, source.length] as [number, number],
      edit: { messageId: 'message', time: '' } as unknown as ComposeState['edit'],
    },
    composeReducer,
  );
  const atoms = createWhisperHelpAtoms(
    { composeAtom, composeFocusedAtom: atom(true) },
    {
      nickname: 'Alice',
      defaultInGame: false,
      channelCharacterId: null,
      channelCharacterName: '',
      resolveCharacter: () => ({ status: 'NotFound' }),
    },
  );
  store.set(atoms.whisperMembersAtom, {
    members: [
      {
        user: { id: 'alice', username: 'alice', nickname: 'Alice' },
        channel: { characterId: null, characterName: '', isMaster: false, joinDate: '' },
      } as unknown as MemberWithUser,
    ],
    characterById: new Map(),
  });
  assert.equal(store.get(atoms.whisperHelpAtom), null);
  assert.equal(
    store.set(atoms.tryConfirmWhisperTargetAtom, `${source};`, source.length + 1),
    false,
  );
});

test('readings are needed even if nobody is found without them', () => {
  const store = createStore();
  const composeAtom = atomWithReducer(makeInitialComposeState(), composeReducer);
  const atoms = createWhisperHelpAtoms(
    { composeAtom, composeFocusedAtom: atom(true) },
    {
      nickname: 'Alice',
      defaultInGame: true,
      channelCharacterId: null,
      channelCharacterName: 'Alice',
      resolveCharacter: () => ({ status: 'NotFound' }),
    },
  );
  const character = { id: 'c', name: '多鲁', key: 'hero', aliases: [] } as unknown as Character;
  const member = {
    user: { id: 'bob', username: 'bob', nickname: 'Bob' },
    channel: { characterId: 'c', characterName: '', isMaster: false, joinDate: '' },
  } as unknown as MemberWithUser;
  const write = (source: string) => {
    store.set(composeAtom, { type: 'setSource', payload: { channelId: 'channel', source } });
    store.set(composeAtom, {
      type: 'setRange',
      payload: { range: [source.length, source.length] },
    });
  };

  write('.h dl');
  assert.equal(store.get(atoms.whisperNeedsReadingsAtom), false);
  store.set(atoms.whisperMembersAtom, {
    members: [member],
    characterById: new Map([['c', character]]),
  });
  assert.equal(store.get(atoms.whisperHelpAtom), null);
  assert.equal(store.get(atoms.whisperNeedsReadingsAtom), true);
  write('hello');
  assert.equal(store.get(atoms.whisperNeedsReadingsAtom), false);
});

test('a word without an at sign is only completed after its suggestion was seen', () => {
  const store = createStore();
  const composeAtom = atomWithReducer(makeInitialComposeState(), composeReducer);
  const atoms = createWhisperHelpAtoms(
    { composeAtom, composeFocusedAtom: atom(true) },
    {
      nickname: 'Alice',
      defaultInGame: false,
      channelCharacterId: null,
      channelCharacterName: '',
      resolveCharacter: () => ({ status: 'NotFound' }),
    },
  );
  store.set(atoms.whisperMembersAtom, {
    members: [
      {
        user: { id: 'bob', username: 'bob', nickname: 'Bob' },
        channel: { characterId: null, characterName: '', isMaster: false, joinDate: '' },
      } as unknown as MemberWithUser,
    ],
    characterById: new Map(),
  });
  const markSeen = (source: string, caret = source.length) =>
    store.set(atoms.markWhisperTargetsSeenAtom, { source, caret });
  const confirm = (written: string) =>
    store.set(atoms.tryConfirmWhisperTargetAtom, written, written.length);

  assert.equal(confirm('.h bo;'), false);
  markSeen('.h b');
  assert.equal(confirm('.h bo;'), false);
  markSeen('.h bo', 3);
  assert.equal(confirm('.h bo;'), false);
  markSeen('.h bo');
  assert.equal(confirm('.h bo;'), true);
  assert.equal(store.get(composeAtom).source, '.h @bob; ');
  assert.equal(confirm('.h @bo;'), true);
});
