import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character, MemberWithUser } from '@boluo/api';
import { parseModifiers } from '@boluo/interpreter';
import { readName } from '../names/reading';
import {
  confirmWhisperTarget,
  findWhisperInput,
  findWhisperTargetIssue,
  listWhisperCandidates,
  matchWhisperTargets,
  pickWhisperTarget,
  whisperTargetHints,
} from './whisperTargets';

const makeMember = (username: string, day: number, characterId: string | null, isMaster = false) =>
  ({
    user: { id: username, username, nickname: username.toUpperCase() },
    channel: {
      characterId,
      characterName: '',
      isMaster,
      joinDate: `2026-01-0${day}T00:00:00Z`,
    },
  }) as unknown as MemberWithUser;

const members = [
  makeMember('master', 1, null, true),
  makeMember('alice', 2, 'dolu'),
  makeMember('bob_2', 3, null),
  makeMember('alina', 4, null),
];
const characterById = new Map([
  ['dolu', { id: 'dolu', name: '多鲁', key: 'thief', aliases: [] } as unknown as Character],
]);
const inGame = listWhisperCandidates(members, characterById, true);
const outOfGame = listWhisperCandidates(members, characterById, false);

const CARET = '|';
const type = (text: string, candidates = inGame): string | null => {
  const caret = text.indexOf(CARET);
  const confirmed = confirmWhisperTarget(text.replace(CARET, ''), caret, candidates, readName);
  if (confirmed == null) return null;
  const { completion } = confirmed;
  const { source } = completion;
  return `${source.slice(0, completion.caret)}${CARET}${source.slice(completion.caret)}`;
};

const pick = (text: string) =>
  pickWhisperTarget(text.replace(CARET, ''), text.indexOf(CARET), 'alice', inGame)?.source;

test('a semicolon completes the target', () => {
  assert.equal(type('.h bo;|'), '.h @bob_2; |');
  assert.equal(type('.h @bo；|'), '.h @bob_2; |');
  assert.equal(type('.h@bo;|'), '.h @bob_2; |');
  assert.equal(type('.in .rh @bo;|'), '.in .rh @bob_2; |');
  assert.equal(type('.h @bob_2; @al;|'), '.h @bob_2; @alice; |');
});

test('other keys belong to the message', () => {
  for (const key of [' ', '\u3000', ',', '，']) {
    assert.equal(type(`.h @bo${key}|`), null);
    assert.equal(type(`.h bo${key}|`), null);
  }
});

test('a word that may be dice or the message is not completed unless it is a mention', () => {
  assert.equal(type('.rh d;|'), null);
  assert.equal(type('.rh @d;|'), '.rh @alice; |');
  assert.equal(type('.h @bob_2; al;|'), null);
  assert.equal(findWhisperInput('.h @bob_2; '), null);
  const input = findWhisperInput('.rh ');
  assert.ok(input);
  const [hint] = whisperTargetHints(matchWhisperTargets(input, inGame, readName), 1, readName);
  assert.equal(hint?.typed, '@d');
});

test('completing in front of other text keeps it', () => {
  assert.equal(type('.h al;| hello'), '.h @alice; |hello');
  assert.equal(type('.h al;|; hello'), '.h @alice; |hello');
  assert.equal(type('.h al;| @bob_2; hello'), '.h @alice; |@bob_2; hello');
  assert.equal(type('.h @al;|ice; @bob_2; hello'), '.h @alice; |@bob_2; hello');
  assert.equal(type('.h al;|ok; hello'), '.h @alice; |ok; hello');
});

test('completing keeps every other target and the whole message, whatever surrounds the caret', () => {
  const lists = [
    { before: '', targets: [] },
    { before: '@bob_2; ', targets: ['bob_2'] },
    { before: '@bob_2;@master； ', targets: ['bob_2', 'master'] },
  ];
  const words = ['al', '@al', '@alic', 'd', '@d'];
  const wordRests = ['', 'ice', 'e', 'ok', '好'];
  const tails = [
    { end: ';', targets: '', body: '' },
    { end: ' ；', targets: '', body: '' },
    { end: ';', targets: ' @alina;', body: '' },
    { end: ';', targets: '@alina; @master；', body: ' @bob_2 knows' },
    { end: '', targets: ' @alina;', body: '' },
    { end: '', targets: '', body: '' },
    { end: '', targets: '', body: ' ask @alina :)' },
    { end: '', targets: '', body: ' @alina knows; @master' },
    { end: '', targets: '', body: '(@alina)' },
  ];
  const messages = ['', ' secret', ' (see @master) :)', ' .r 1d6', ' one; two'];
  const allNames = ['alice', 'dolu'];
  const read = (source = '') => {
    const { whisper } = parseModifiers(source);
    assert.ok(whisper, source);
    const message = source.slice(whisper.start + whisper.len).trim();
    return { usernames: whisper.usernames, message };
  };

  for (const command of ['.h ', '.in .rh '])
    for (const list of lists)
      for (const word of words)
        for (const rest of wordRests)
          for (const tail of tails)
            for (const message of messages) {
              const hasAt = word.startsWith('@');
              const needsAt = command.includes('.rh') || list.before !== '';
              if (needsAt && !hasAt) continue;
              const before = `${command}${list.before}${word}`;
              const after = `${rest}${tail.end}${tail.targets}${tail.body}${message}`;
              const isName = allNames.includes(word.replace('@', '') + rest);
              const isTarget = hasAt && /^\w*$/.test(rest) && tail.end !== '';
              const isWholeWord = rest === '' || isName || isTarget;
              const expected = isWholeWord
                ? {
                    usernames: [...list.targets, 'alice', ...(tail.targets.match(/\w+/g) ?? [])],
                    message: `${tail.body}${message}`.trim(),
                  }
                : { usernames: [...list.targets, 'alice'], message: after.trim() };
              const label = `${before}${CARET}${after}`;
              assert.deepEqual(read(pick(label)), expected, `pick ${label}`);
              const ended = type(`${before};${CARET}${after}`);
              assert.deepEqual(read(ended?.replace(CARET, '')), expected, `end ${label}`);
            }
});

test('a picked target keeps the targets and the message after it', () => {
  assert.equal(pick('.h|'), '.h @alice; ');
  assert.equal(pick('.h | secret'), '.h @alice; secret');
  assert.equal(pick('.h |@bob_2; secret'), '.h @alice; @bob_2; secret');
  assert.equal(pick('.h|r 1d100'), undefined);
});

test('a newline after the caret still ends the list', () => {
  assert.equal(pick('.h @al|;\n@bob_2; hi'), '.h @alice; \n@bob_2; hi');
  assert.equal(type('.h al;|  \n@bob_2; hi'), '.h @alice; |\n@bob_2; hi');
  const { whisper } = parseModifiers('.h @alice; \n@bob_2; hi');
  assert.deepEqual(whisper && whisper.usernames, ['alice']);
});

test('members are found by their character only in game', () => {
  for (const query of ['dl', '多鲁', 'thief', 'al']) {
    assert.equal(type(`.h ${query};|`), '.h @alice; |', query);
  }
  assert.equal(type('.h dl;|', outOfGame), null);
  assert.equal(type('.h al;|', outOfGame), '.h @alice; |');
});

test('a listed member gives way to others, unless they are spelled out again', () => {
  assert.equal(type('.h @alice; @alice;|'), '.h @alice; @alice; |');
  assert.equal(type('.h @alice; @al;|'), '.h @alice; @alina; |');
});

test('nothing is completed without a target, or in the message', () => {
  for (const text of [
    '.h;|',
    '.h @;|',
    '.h xyz;|',
    '.h @xyz;|',
    '.h @alice @bo;|',
    '.h hello bo;|',
    '.h @alice hello bo;|',
    '.h @alice; hello @bo;|',
    '.h @alice;\n@bo;|',
    '.h (bo;|',
    '.h\nbo;|',
    '.h .me bo;|',
    '.h(@alice) @bo;|',
    'bo;|',
    '@bo;|',
  ]) {
    assert.equal(type(text), null, text);
  }
});

test('everyone who is not listed is offered at first, with the masters last', () => {
  const input = findWhisperInput('.h @bob_2; @');
  assert.ok(input);
  const match = matchWhisperTargets(input, inGame, readName);
  assert.equal(match.selected, null);
  assert.deepEqual(
    whisperTargetHints(match, 5, readName).map(({ candidate, typed }) => [
      candidate.user.username,
      typed,
    ]),
    [
      ['alice', 'd'],
      ['alina', 'alin'],
      ['master', 'm'],
    ],
  );
});

test('a username comes before the character of an older member with the same name', () => {
  const namesakes = listWhisperCandidates(
    [makeMember('carol', 1, 'bob'), makeMember('bob', 2, null)],
    new Map([['bob', { id: 'bob', name: 'Bob', key: 'b', aliases: [] } as unknown as Character]]),
    true,
  );
  assert.equal(type('.h @bob;|', namesakes), '.h @bob; |');
  assert.equal(type('.h bob;|', namesakes), '.h @bob; |');
  assert.equal(type('.h b;|', namesakes), '.h @carol; |');
});

test('completing a target keeps the masters excluded', () => {
  const input = findWhisperInput('.h! @al');
  assert.equal(input?.excludesMaster, true);
  assert.equal(pick('.h!|'), '.h! @alice; ');
  assert.equal(pick('.h! @al|'), '.h! @alice; ');
});

test('typing what a hint shows whispers to its member', () => {
  for (const source of [
    '.h',
    '.h ',
    '.h @',
    '.h a',
    '.h @a',
    '.rh',
    '.rh ',
    '.in .h',
    '.me .rh @',
    '.h @bob_2;@',
    '.h @bob_2; @a',
  ]) {
    const input = findWhisperInput(source);
    assert.ok(input, source);
    const hints = whisperTargetHints(matchWhisperTargets(input, inGame, readName), 8, readName);
    assert.notEqual(hints.length, 0, source);
    for (const { candidate, typed } of hints) {
      assert.ok(typed != null && typed.startsWith(input.query), source);
      const written: string = `${source}${typed.slice(input.query.length)};`;
      const { whisper } = parseModifiers(type(`${written}|`)?.replace(CARET, '') ?? written);
      assert.equal(whisper && whisper.usernames.at(-1), candidate.user.username, written);
    }
  }
});

test('hints do not select a member who is already listed', () => {
  const candidates = listWhisperCandidates(
    [makeMember('alice', 1, 'a'), makeMember('bob', 2, null)],
    new Map([['a', { id: 'a', name: 'Alice', key: 'b', aliases: [] } as unknown as Character]]),
    true,
  );
  const input = findWhisperInput('.h @alice; @');
  assert.ok(input);
  const hints = whisperTargetHints(matchWhisperTargets(input, candidates, readName), 8, readName);
  assert.deepEqual(
    hints.map(({ typed }) => typed),
    ['bo'],
  );
  assert.equal(type('.h @alice; @bo;|', candidates), '.h @alice; @bob; |');
});

test('a target who is not a member is reported once the members are loaded', () => {
  const issue = { type: 'UnknownWhisperTarget', target: '@小明' };
  assert.deepEqual(findWhisperTargetIssue('.h @alice; @小明; hi', members), issue);
  assert.equal(findWhisperTargetIssue('.h @alice; @小明; hi', null), null);
  assert.equal(findWhisperTargetIssue('.h @alice; hi', members), null);
  assert.equal(findWhisperTargetIssue('.h! @alice; hi', members), null);
  for (const source of ['.h! hi', '.h! @alice hi', '.h！\n@alice; hi']) {
    assert.deepEqual(findWhisperTargetIssue(source, null), { type: 'WhisperToNobody' }, source);
  }
  assert.equal(findWhisperTargetIssue('.h @小明 hi', members), null);
  assert.equal(findWhisperTargetIssue('.h @alice; @bob_2 is lying', members), null);
});

test('a member mentioned in front of the message is reported', () => {
  const issue = { type: 'MentionedOutsideWhisper', target: '@alice' };
  for (const text of [
    '@alice hi',
    '@alice你好',
    '@alice, @bob_2 hi',
    '@alice @bob_2; hi',
    '@stranger @alice hi',
  ]) {
    assert.deepEqual(findWhisperTargetIssue(`.h ${text}`, members), issue, text);
  }
});

test('a mentioned master is not reported, as masters read every whisper', () => {
  assert.equal(findWhisperTargetIssue('.h @master hi', members), null);
  assert.deepEqual(findWhisperTargetIssue('.h @master @alice hi', members), {
    type: 'MentionedOutsideWhisper',
    target: '@alice',
  });
});

test('a mention below the command is a part of the message', () => {
  assert.equal(findWhisperTargetIssue('.h\n@alice hi', members), null);
  assert.equal(findWhisperTargetIssue('.h\n@alice; hi', members), null);
  assert.equal(findWhisperTargetIssue('.h @stranger\n@alice hi', members), null);
  assert.deepEqual(findWhisperTargetIssue('.h @alice\nhi', members), {
    type: 'MentionedOutsideWhisper',
    target: '@alice',
  });
});

test('nothing is reported while a mention is being written', () => {
  for (const text of ['@alice', '@alice2', '@alice ', '@alice @bo', '@alice, ', '@alic hi']) {
    assert.equal(findWhisperTargetIssue(`.h ${text}`, members), null, text);
  }
});
