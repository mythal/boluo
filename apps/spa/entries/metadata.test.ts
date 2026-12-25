import assert from 'node:assert/strict';
import test from 'node:test';
import type { IntlShape } from 'react-intl';
import {
  collectOtherScopeIdentifiers,
  entryAliasIssue,
  hasEntryKeyConflict,
  isValidEntryDisplayName,
  isValidEntryKey,
  normalizeEntryDisplayName,
} from './metadata';

test('validates Entry display names using Unicode length', () => {
  assert.equal(isValidEntryDisplayName(''), true);
  assert.equal(isValidEntryDisplayName('  '), true);
  assert.equal(isValidEntryDisplayName(' P '), true);
  assert.equal(isValidEntryDisplayName('肖像'), true);
  assert.equal(isValidEntryDisplayName('力'), true);
  assert.equal(isValidEntryDisplayName('😀'.repeat(32)), true);
  assert.equal(isValidEntryDisplayName('😀'.repeat(33)), false);
});

test('validates Entry keys using server identifier rules', () => {
  assert.equal(isValidEntryKey('portrait-123-abcdef'), true);
  assert.equal(isValidEntryKey('肖像:正面'), true);
  assert.equal(isValidEntryKey('艺术(摄影)'), true);
  assert.equal(isValidEntryKey('科学（化学）'), true);
  assert.equal(isValidEntryKey('contains spaces'), false);
  assert.equal(isValidEntryKey(''), false);
  assert.equal(isValidEntryKey('x'.repeat(65)), false);
});

test('display name length is checked after NFC normalization', () => {
  assert.equal(isValidEntryDisplayName('e\u0301'), true);
  assert.equal(isValidEntryDisplayName('e\u0301'.repeat(32)), true);
  assert.equal(isValidEntryDisplayName('e\u0301'.repeat(33)), false);
  assert.equal(isValidEntryDisplayName('  Cafe\u0301  '), true);
});

test('display names normalize consistently for validation, comparison, and submission', () => {
  assert.equal(normalizeEntryDisplayName('  Cafe\u0301  '), 'Café');
  assert.equal(normalizeEntryDisplayName('Cafe\u0301'), normalizeEntryDisplayName('Café'));
  assert.equal(normalizeEntryDisplayName('  '), '');
  assert.equal(normalizeEntryDisplayName('Ａ B'), 'Ａ B');
});

test('collectOtherScopeIdentifiers excludes current entry and normalizes case', () => {
  const used = collectOtherScopeIdentifiers(
    [
      { id: '1', key: 'HP', aliases: ['生命'] },
      { id: '2', key: 'MP', aliases: ['Mana'] },
    ],
    '1',
  );
  assert.equal(used.has('hp'), false);
  assert.equal(used.has('mp'), true);
  assert.equal(used.has('mana'), true);
});

test('hasEntryKeyConflict allows other-width aliases and unchanged keys of existing states', () => {
  const conflict = (key: string, savedKey: string | undefined, aliases: string[], other = '') =>
    hasEntryKeyConflict({ key, savedKey, aliases, otherIdentifiers: new Set([other]) });

  assert.equal(conflict('射击:手枪', '射击:手枪', ['射击：手枪']), false);
  assert.equal(conflict('hp', 'mp', ['HP']), true);
  assert.equal(conflict('射击：手枪', '射击：手枪', [], '射击:手枪'), false);
  assert.equal(conflict('射击：手枪', 'hp', [], '射击:手枪'), true);
  assert.equal(conflict('射击：手枪', undefined, [], '射击:手枪'), true);
});

test('entryAliasIssue explains the first reason an alias cannot be added', () => {
  const intl = {
    formatMessage: ({ defaultMessage }: { defaultMessage: string }) => defaultMessage,
  } as unknown as IntlShape;
  const issue = (alias: string, aliases: string[] = ['生命']) =>
    entryAliasIssue(intl, {
      alias,
      key: 'HP',
      aliases,
      otherIdentifiers: new Set(['mp']),
      isValid: isValidEntryKey,
      invalidMessage: 'invalid',
    });
  assert.equal(issue('health'), null);
  assert.equal(issue('two words'), 'invalid');
  for (const used of ['hp', 'MP', '生命']) assert.match(issue(used) ?? '', /already in use/);
  assert.match(issue('two words', ['a', 'b', 'c', 'd']) ?? '', /Maximum of/);
});
