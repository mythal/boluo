import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character } from '@boluo/api';
import { atom, createStore } from 'jotai';
import { atomWithReducer } from 'jotai/utils';
import { recentCharacterIdsAtomFamily } from '../characters/recentCharacters';
import { composeReducer, makeInitialComposeState } from './compose.reducer';
import { createNameHelpAtoms } from './name-help';

const dolu = {
  id: 'dolu',
  name: 'Dolu',
  key: 'dolu',
  aliases: [],
  archivedAt: null,
  created: '2026-01-01T00:00:00Z',
} as unknown as Character;

const setup = (defaultInGame: boolean) => {
  const store = createStore();
  const composeFocusedAtom = atom(true);
  const composeAtom = atomWithReducer(makeInitialComposeState(), composeReducer);
  const atoms = createNameHelpAtoms(
    {
      composeAtom,
      composeFocusedAtom,
      isComposeEmptyAtom: atom((get) => get(composeAtom).source === ''),
      namePanelOpenAtom: atom(false),
    },
    {
      channelId: 'channel',
      spaceId: 'space',
      userId: 'user',
      activeCharacters: [dolu],
      speakerOptions: {
        nickname: 'Alice',
        defaultInGame,
        channelCharacterId: null,
        channelCharacterName: '',
        resolveCharacter: () => ({ status: 'Found', character: dolu }),
      },
    },
  );
  const select = (start: number, end = start) =>
    store.set(composeAtom, { type: 'setRange', payload: { range: [start, end] } });
  const write = (source: string) => {
    store.set(composeAtom, { type: 'setSource', payload: { channelId: 'channel', source } });
    select(source.length);
  };
  const see = () => {
    const help = store.get(atoms.nameHelpAtom);
    assert.equal(help?.type, 'QuickSwitch');
    const { source } = store.get(composeAtom);
    store.set(atoms.markQuickSwitchSeenAtom, { source, caret: source.length });
  };
  const confirm = (written: string) => store.set(atoms.tryConfirmQuickSwitchAtom, written);
  return {
    store,
    atoms,
    composeAtom,
    composeFocusedAtom,
    write,
    select,
    see,
    confirm,
    source: () => store.get(composeAtom).source,
  };
};

test('in game, an abbreviation is confirmed without waiting for the popover', () => {
  const { write, confirm, source } = setup(true);
  write('do');
  assert.equal(confirm('do;'), true);
  assert.equal(source(), '.as @dolu; ');
});

test('out of game, an abbreviation is only confirmed when it was seen', () => {
  const { write, see, confirm, source } = setup(false);
  write('d');
  see();
  write('do');
  assert.equal(confirm('do;'), false);
  see();
  assert.equal(confirm('do;'), true);
  assert.equal(source(), '.as @dolu; ');
});

test('what was seen in another draft does not count', () => {
  const { write, see, confirm } = setup(false);
  write('do');
  see();
  write('');
  write('do');
  assert.equal(confirm('do;'), false);
});

test('the mode is that of the draft, not of the channel', () => {
  const inGame = setup(false);
  inGame.write('.in do');
  assert.equal(inGame.confirm('.in do;'), true);
  const outOfGame = setup(true);
  outOfGame.write('.out do');
  assert.equal(outOfGame.confirm('.out do;'), false);
});

test('an abbreviation after a chosen speaker is the message, but a semicolon still switches', () => {
  const { store, atoms, write, confirm } = setup(true);
  store.set(recentCharacterIdsAtomFamily({ spaceId: 'space', userId: 'user' }), ['dolu']);
  write('.as Bob; do');
  assert.equal(store.get(atoms.nameHelpAtom), null);
  assert.equal(confirm('.as Bob; do;'), false);
  assert.equal(confirm('.as Bob; ; '), true);
});

test('a switch replaces the abbreviation and the previous speaker, but keeps other commands', () => {
  for (const [written, switched] of [
    ['.me do;', '.as @dolu; .me '],
    ['.in do；', '.as @dolu; '],
    ['.out do;', '.as @dolu; '],
    ['.as Bob; .me ; ', '.as @dolu; .me '],
    ['.in ; ', '.as @dolu; '],
  ] as const) {
    const { store, write, see, confirm, source } = setup(true);
    store.set(recentCharacterIdsAtomFamily({ spaceId: 'space', userId: 'user' }), ['dolu']);
    write(written.slice(0, -1));
    see();
    assert.equal(confirm(written), true, written);
    assert.equal(source(), switched, written);
  }
});

test('nothing is offered while the caret is inside the abbreviation', () => {
  const { store, atoms, write, select } = setup(true);
  const helpType = () => store.get(atoms.nameHelpAtom)?.type;
  write('do');
  select(1);
  assert.equal(helpType(), undefined);
  select(0, 2);
  assert.equal(helpType(), undefined);
  select(2);
  assert.equal(helpType(), 'QuickSwitch');
});

test('a dismissed name prompt stays away until the next draft, but not the quick switch', () => {
  const { store, atoms, composeAtom, write } = setup(true);
  const helpType = () => store.get(atoms.nameHelpAtom)?.type;
  write('hello');
  assert.equal(helpType(), 'ChooseName');
  store.set(composeAtom, { type: 'dismissNamePrompt', payload: {} });
  store.set(composeAtom, { type: 'toggleAction', payload: {} });
  assert.equal(helpType(), undefined);
  write('do');
  assert.equal(helpType(), 'QuickSwitch');
  write('');
  write('hello');
  assert.equal(helpType(), 'ChooseName');
});

test('no name is asked for while an input method is about to confirm a switch', () => {
  const { store, atoms, composeAtom, write } = setup(true);
  write('do');
  store.set(composeAtom, { type: 'compositionStart', payload: {} });
  write('do;');
  assert.equal(store.get(atoms.nameHelpAtom), null);
});

test('closing the name panel while no name is needed does not dismiss a later prompt', () => {
  const { store, atoms, composeAtom, write } = setup(false);
  const helpType = () => store.get(atoms.nameHelpAtom)?.type;
  const setInGame = (inGame: boolean) =>
    store.set(composeAtom, { type: 'setInGame', payload: { inGame } });
  write('hello');
  store.set(atoms.dismissNamePromptAtom);
  setInGame(true);
  assert.equal(helpType(), 'ChooseName');
  store.set(atoms.dismissNamePromptAtom);
  assert.equal(helpType(), undefined);
});

test('only a name prompt that was shown stays without the focus', () => {
  const { store, atoms, composeAtom, composeFocusedAtom, write } = setup(true);
  const helpType = () => store.get(atoms.nameHelpAtom)?.type;
  write('hello');
  store.set(composeFocusedAtom, false);
  assert.equal(helpType(), undefined);
  store.set(composeAtom, { type: 'showNamePrompt', payload: {} });
  assert.equal(helpType(), 'ChooseName');
  write('do');
  assert.equal(helpType(), undefined);
});

test('the last character is the most recent one that can still be used', () => {
  const { store, atoms } = setup(true);
  assert.equal(store.get(atoms.lastSpokenCharacterAtom), null);
  const recentIdsAtom = recentCharacterIdsAtomFamily({ spaceId: 'space', userId: 'user' });
  store.set(recentIdsAtom, ['dolu']);
  store.set(recentIdsAtom, ['archived']);
  assert.equal(store.get(atoms.lastSpokenCharacterAtom), dolu);
});
