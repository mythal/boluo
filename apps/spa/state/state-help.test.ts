import assert from 'node:assert/strict';
import test from 'node:test';
import { atom, createStore } from 'jotai';
import { atomWithReducer } from 'jotai/utils';
import type { ScopeEntry } from '../entries/scope-entries';
import type { SpeakerCountersState } from '../counters/types';
import { composeReducer, makeInitialComposeState } from './compose.reducer';
import { createStateHelpAtoms } from './state-help';

const entry = (key: string, pos: number) =>
  ({
    id: key,
    key,
    displayName: '',
    aliases: [],
    pos,
    components: {
      'core/counter': { payloadType: 'JSON', schemaVersion: 1, data: { value: 5 } },
    },
  }) as unknown as ScopeEntry;

const setup = (counters?: SpeakerCountersState) => {
  const store = createStore();
  const composeAtom = atomWithReducer(makeInitialComposeState(), composeReducer);
  const atoms = createStateHelpAtoms({
    composeAtom,
    composeFocusedAtom: atom(true),
    speakerCountersAtom: atom<SpeakerCountersState>(
      counters ?? {
        type: 'Ready',
        scopeId: 'scope',
        entries: [entry('speed', 0), entry('力量', 1)],
        canEdit: true,
        isRefreshing: false,
        lastRefreshFailed: false,
      },
    ),
    callablePresetsAtom: atom({ byName: {}, variables: {}, suggestions: [], isIncomplete: false }),
    recentStateKeysAtom: atom<string[]>([]),
  });
  const write = (source: string) => {
    store.set(composeAtom, { type: 'setSource', payload: { channelId: 'channel', source } });
    store.set(composeAtom, {
      type: 'setRange',
      payload: { range: [source.length, source.length] },
    });
  };
  const markSeen = (source: string, caret = source.length) =>
    store.set(atoms.markStatesSeenAtom, { source, caret });
  const type = (written: string) => store.set(atoms.tryConfirmStateAtom, written, written.length);
  const readSource = () => store.get(composeAtom).source;
  return { store, atoms, write, markSeen, type, readSource };
};

test('a new state is not replaced by another unless its suggestion has been seen', () => {
  const { write, markSeen, type, readSource } = setup();
  write('.st sp');
  assert.equal(type('.st sp '), false);
  markSeen('.st s');
  assert.equal(type('.st sp '), false);
  markSeen('.st sp');
  assert.equal(type('.st sp '), true);
  assert.equal(readSource(), '.st speed ');
});

test('nothing is replaced before its suggestion has been seen', () => {
  for (const [source, key, expected] of [
    ['.ra sp', ' ', '.ra speed '],
    ['.r sp', ' ', '.r speed '],
    ['{sp', '}', '{speed}'],
    ['{sp', ' ', '{speed '],
    ['【sp', '】', '【speed】'],
  ] as const) {
    const { write, markSeen, type, readSource } = setup();
    write(source);
    assert.equal(type(source + key), false, source);
    markSeen(source);
    assert.equal(type(source + key), true, source);
    assert.equal(readSource(), expected);
  }
});

test('seeing a suggestion elsewhere in the same text does not count', () => {
  const { store, atoms, write, markSeen } = setup();
  const source = '.st s-1, 力-1';
  const caret = '.st s'.length;
  write(source);
  const confirm = () => store.set(atoms.tryConfirmStateAtom, '.st s -1, 力-1', caret + 1);
  markSeen(source, '.st s-1, 力'.length);
  assert.equal(confirm(), false);
  markSeen(source, caret);
  assert.equal(confirm(), true);
});

test('nothing is offered until the states are loaded', () => {
  for (const type of ['Loading', 'Error', 'Unavailable'] as const) {
    const { store, atoms, write } = setup({ type });
    write('.st ');
    assert.equal(store.get(atoms.stateHelpAtom), null, type);
  }
});
