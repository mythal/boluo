import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character, MemberWithUser } from '@boluo/api';
import { atom, createStore } from 'jotai';
import { atomWithReducer } from 'jotai/utils';
import { composeReducer, type ComposeState, makeInitialComposeState } from './compose.reducer';
import { createWhisperHelpAtoms, UNLOADED_WHISPER_MEMBERS } from './whisper-help';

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
  const whisperMembersAtom = atom(UNLOADED_WHISPER_MEMBERS);
  const atoms = createWhisperHelpAtoms(
    { composeAtom, composeFocusedAtom: atom(true), whisperMembersAtom },
    {
      nickname: 'Alice',
      defaultInGame: false,
      channelCharacterId: null,
      channelCharacterName: '',
      resolveCharacter: () => ({ status: 'NotFound' }),
    },
  );
  store.set(whisperMembersAtom, {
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
  const whisperMembersAtom = atom(UNLOADED_WHISPER_MEMBERS);
  const atoms = createWhisperHelpAtoms(
    { composeAtom, composeFocusedAtom: atom(true), whisperMembersAtom },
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
  store.set(whisperMembersAtom, {
    members: [member],
    characterById: new Map([['c', character]]),
  });
  assert.equal(store.get(atoms.whisperHelpAtom), null);
  assert.equal(store.get(atoms.whisperNeedsReadingsAtom), true);
  write('hello');
  assert.equal(store.get(atoms.whisperNeedsReadingsAtom), false);
});

test('nobody is completed in game before the characters are loaded', () => {
  const store = createStore();
  const composeAtom = atomWithReducer(makeInitialComposeState(), composeReducer);
  const whisperMembersAtom = atom(UNLOADED_WHISPER_MEMBERS);
  const atoms = createWhisperHelpAtoms(
    { composeAtom, composeFocusedAtom: atom(true), whisperMembersAtom },
    {
      nickname: 'Alice',
      defaultInGame: true,
      channelCharacterId: null,
      channelCharacterName: 'Alice',
      resolveCharacter: () => ({ status: 'NotFound' }),
    },
  );
  const member = (username: string, characterId: string | null) =>
    ({
      user: { id: username, username, nickname: username },
      channel: { characterId, characterName: '', isMaster: false, joinDate: '' },
    }) as unknown as MemberWithUser;
  const members = [member('alice', 'c'), member('foxtrot', null)];
  const character = { id: 'c', name: '狐', key: 'kitsune', aliases: ['fox'] };
  const confirm = () => store.set(atoms.tryConfirmWhisperTargetAtom, '.h @fox;', 8);

  store.set(whisperMembersAtom, { members, characterById: null });
  assert.equal(confirm(), false);
  store.set(whisperMembersAtom, {
    members,
    characterById: new Map([['c', character as unknown as Character]]),
  });
  assert.equal(confirm(), true);
  assert.equal(store.get(composeAtom).source, '.h @alice; ');
});

test('a word without an at sign is only completed after its suggestion was seen', () => {
  const store = createStore();
  const composeAtom = atomWithReducer(makeInitialComposeState(), composeReducer);
  const whisperMembersAtom = atom(UNLOADED_WHISPER_MEMBERS);
  const atoms = createWhisperHelpAtoms(
    { composeAtom, composeFocusedAtom: atom(true), whisperMembersAtom },
    {
      nickname: 'Alice',
      defaultInGame: false,
      channelCharacterId: null,
      channelCharacterName: '',
      resolveCharacter: () => ({ status: 'NotFound' }),
    },
  );
  store.set(whisperMembersAtom, {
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
