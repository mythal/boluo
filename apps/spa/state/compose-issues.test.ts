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
import type { WhisperMembers } from './whisper-help';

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
  const whisperMembersAtom = atom<Pick<WhisperMembers, 'members'>>({ members: null });
  const issuesAtom = createComposeIssuesAtom(
    { composeAtom, checkComposeAtom, commandIssueAtom, sendingAtom, whisperMembersAtom },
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
  store.set(sendingAtom, false);
  const whisper = { ...store.get(composeAtom), source: '.out .h @stranger; hello' };
  store.set(composeAtom, whisper);
  store.set(checkComposeAtom, null);
  store.set(commandIssueAtom, null);
  assert.deepEqual(store.get(issuesAtom), []);
  store.set(whisperMembersAtom, { members: [] });
  assert.deepEqual(store.get(issuesAtom), [{ type: 'UnknownWhisperTarget', target: '@stranger' }]);
  assert.equal(hasBlockingComposeIssue(store.get(issuesAtom)), true);
  store.set(composeAtom, { ...whisper, edit: { messageId: 'm', time: '' } as never });
  assert.deepEqual(store.get(issuesAtom), []);
  store.set(composeAtom, { ...store.get(composeAtom), source: '.out hello' });
  store.set(checkComposeAtom, null);
  store.set(commandIssueAtom, null);
  store.set(sendingAtom, false);
  assert.deepEqual(store.get(issuesAtom), []);
});

test('a member mentioned in a whisper to the master does not block sending', () => {
  assert.equal(
    isBlockingComposeIssue({ type: 'MentionedOutsideWhisper', target: '@alice' }),
    false,
  );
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
