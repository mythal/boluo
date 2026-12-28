import assert from 'node:assert/strict';
import test from 'node:test';
import { atom, createStore } from 'jotai';
import {
  createComposeIssuesAtom,
  hasBlockingComposeIssue,
  isBlockingComposeIssue,
} from './compose-issues';
import { makeInitialComposeState, type ComposeError } from './compose.reducer';
import type { CommandIssue } from '../counters/types';

test('creating a counter named like an existing one does not block sending', () => {
  assert.equal(
    isBlockingComposeIssue({ type: 'NewCounterNamedLikeDisplayName', counterName: '生命值' }),
    false,
  );
});

test('shared compose issues track draft, counter and sending state independently', () => {
  const store = createStore();
  const composeAtom = atom({ ...makeInitialComposeState(), source: '.as @missing; .st' });
  const checkComposeAtom = atom<ComposeError | null>(null);
  const commandIssueAtom = atom<CommandIssue | null>({ type: 'MissingCharacter' });
  const sendingAtom = atom(false);
  const issuesAtom = createComposeIssuesAtom(
    { composeAtom, checkComposeAtom, commandIssueAtom, sendingAtom },
    {
      nickname: 'Player',
      defaultInGame: true,
      channelCharacterId: null,
      channelCharacterName: '',
      resolveCharacter: () => ({ status: 'NotFound' }),
    },
  );
  assert.deepEqual(store.get(issuesAtom), [
    { type: 'CharacterReferenceUnavailable', identifier: 'missing', reason: 'NotFound' },
    { type: 'MissingCharacter' },
  ]);
  store.set(composeAtom, { ...store.get(composeAtom), source: '.st' });
  store.set(checkComposeAtom, { type: 'NO_NAME' });
  store.set(sendingAtom, true);
  assert.deepEqual(store.get(issuesAtom), [
    { type: 'NO_NAME' },
    { type: 'MissingCharacter' },
    { type: 'SENDING' },
  ]);
  store.set(composeAtom, { ...store.get(composeAtom), source: '.out hello' });
  store.set(checkComposeAtom, null);
  store.set(commandIssueAtom, null);
  store.set(sendingAtom, false);
  assert.deepEqual(store.get(issuesAtom), []);
});

test('pending and retryable load issues do not block send, while validation and sending issues do', () => {
  assert.equal(isBlockingComposeIssue({ type: 'LoadingCounters' }), false);
  assert.equal(isBlockingComposeIssue({ type: 'LoadFailed' }), false);
  assert.equal(
    isBlockingComposeIssue({
      type: 'CharacterReferenceUnavailable',
      identifier: 'hero',
      reason: 'Loading',
    }),
    false,
  );
  assert.equal(
    isBlockingComposeIssue({
      type: 'CharacterReferenceUnavailable',
      identifier: 'hero',
      reason: 'Error',
    }),
    false,
  );
  assert.equal(
    hasBlockingComposeIssue([
      { type: 'LoadingCounters' },
      { type: 'LoadFailed' },
      { type: 'CharacterReferenceUnavailable', identifier: 'hero', reason: 'Loading' },
      { type: 'CharacterReferenceUnavailable', identifier: 'hero', reason: 'Error' },
    ]),
    false,
  );

  for (const issue of [
    { type: 'TEXT_EMPTY' },
    { type: 'NO_NAME' },
    { type: 'SENDING' },
    { type: 'MissingCharacter' },
    { type: 'InvalidStateCommand' },
    { type: 'UnknownCounter', counterName: 'hp' },
    { type: 'CharacterReferenceUnavailable', identifier: 'hero', reason: 'NotFound' },
  ] as const) {
    assert.equal(isBlockingComposeIssue(issue), true, issue.type);
    assert.equal(hasBlockingComposeIssue([{ type: 'LoadingCounters' }, issue]), true, issue.type);
  }
});
