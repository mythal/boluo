import assert from 'node:assert/strict';
import test from 'node:test';
import type { Character } from '@boluo/api';
import { splitTyped } from '../names/match';
import { matchCharacters } from './match';
import { readWrittenName } from '../names/nameUnits';
import {
  MAX_SHOWN_CANDIDATES,
  type QuickSwitchContext,
  quickSwitchHints,
  resolveQuickSwitch,
} from './quickSwitch';
import { readName } from '../names/reading';

const makeCharacter = (name: string, day: number, overrides: Partial<Character> = {}) =>
  ({
    id: name,
    name,
    key: `key${day}`,
    aliases: [],
    archivedAt: null,
    created: `2026-01-${String(day).padStart(2, '0')}T00:00:00Z`,
    ...overrides,
  }) as unknown as Character;

const duolu = makeCharacter('多鲁', 1);
const dala = makeCharacter('达拉', 2);

const hintFor = (
  character: Character,
  query: string,
  candidates: Character[],
  read = readName,
): string | null | undefined =>
  quickSwitchHints(
    { type: 'Match', candidates, selected: candidates[0]!, query },
    candidates.length,
    read,
  ).find((hint) => hint.character === character)?.typed;

const match = (query: string, ...characters: Character[]) =>
  matchCharacters(query, characters, readName).map(({ name }) => name);

test('an abbreviation keeps its character when another one is created', () => {
  assert.deepEqual(match('dl', dala, duolu), ['多鲁', '达拉']);
  assert.deepEqual(match('dal', dala, duolu), ['达拉']);
  assert.deepEqual(match('DUOL', dala, duolu), ['多鲁']);
});

test('an exact alias comes before older characters', () => {
  const aliased = makeCharacter('达拉', 2, { aliases: ['dl'] });
  assert.deepEqual(match('dl', duolu, aliased), ['达拉', '多鲁']);
});

test('names are matched by every reading, in both scripts', () => {
  for (const [name, queries] of [
    ['多魯', ['dl', 'duolu', '多']],
    ['曾国藩', ['zgf', 'cgf']],
    ['伊丽娜·考利安娜', ['yln', 'klan', '考利']],
    ['吕布', ['lvb', 'lub']],
    ['鹿目まどか', ['lm', 'mdk', 'madoka', 'まど', 'lmmdk']],
    ['ラーメン', ['ramen', 'raamen', 'らー', 'rm']],
    ['キャット', ['kyatto', 'kt']],
    ['フィオナ', ['fiona', 'fyiona', 'fon']],
    ['ティナ', ['tina', 'tn']],
    ['ヴァン', ['van', 'vn']],
    ['ウェンディ', ['wendi', 'wnd']],
    ['デューク', ['dyuuku', 'dk']],
    ['シューベルト', ['syuuberuto', 'shuuberuto']],
    ['マッティ', ['matti', 'mati']],
    ['しょうた', ['shota', 'shouta', 'syouta', 'syota', 'st', 'sut']],
    ['つき', ['tuki', 'tsuki', 'tk']],
    ['しま', ['sima', 'shima']],
    ['ふじこ', ['huziko', 'fujiko']],
    ['いっちゃん', ['icchan', 'itchan', 'ittyann']],
    ['おおの', ['ono', 'oono', 'on']],
    ['いのうえ', ['inoue', 'inoe', 'inue']],
    ['ちづる', ['chizuru', 'tiduru']],
    ['佐々木', ['zzm', 'zuozuomu', '佐々']],
    ['Alice Smith', ['al', 'smi', 'as', 'alice s']],
  ] as const) {
    for (const query of queries)
      assert.deepEqual(match(query, makeCharacter(name, 1)), [name], query);
  }
});

test('syllables separated by an input method match', () => {
  assert.deepEqual(match("d'l", duolu), ['多鲁']);
  assert.deepEqual(match('d l', duolu), ['多鲁']);
});

test('text that only shares some letters does not match', () => {
  for (const query of ['l', 'ol', 'dx', 'duolux', '鲁', '1', '…']) {
    assert.deepEqual(match(query, duolu), [], query);
  }
});

test('a small tsu without a kana after it has no reading, and can be left out', () => {
  for (const name of ['突っ込み', 'えっ', 'あっっ']) {
    assert.deepEqual(match('un', makeCharacter(name, 1)), [], name);
  }
  assert.deepEqual(match('突っ込', makeCharacter('突っ込み', 1)), ['突っ込み']);
  assert.deepEqual(match('turu', makeCharacter('突っ入', 1)), ['突っ入']);
});

test('kana is preferred over the pinyin of an older character', () => {
  assert.deepEqual(match('md', makeCharacter('木大', 1), makeCharacter('まどか', 2)), [
    'まどか',
    '木大',
  ]);
});

test('names and identifiers match before the readings are loaded', () => {
  const alice = makeCharacter('多鲁', 1, { aliases: ['duo'] });
  assert.equal(matchCharacters('du', [alice], readWrittenName).length, 1);
  assert.equal(matchCharacters('dl', [alice], readWrittenName).length, 0);
});

test('initials and later words match without the readings', () => {
  const alice = makeCharacter('Alice Smith', 1);
  for (const query of ['as', 'smi', 'alice s']) {
    assert.deepEqual(matchCharacters(query, [alice], readWrittenName), [alice], query);
  }
});

test('a whole name comes before older characters whose names continue it', () => {
  assert.deepEqual(match('张三', makeCharacter('张三丰', 1), makeCharacter('张三', 2)), [
    '张三',
    '张三丰',
  ]);
});

test('a hint can be typed as it is shown', () => {
  const older = makeCharacter('Alicea', 1);
  const alice = makeCharacter('Alice B', 2, { key: 'k' });
  const candidates = matchCharacters('alice', [older, alice], readWrittenName);
  const typed = hintFor(alice, 'alice', candidates, readWrittenName);
  assert.equal(typed, 'aliceb');
  const [first] = matchCharacters(typed ?? '', [older, alice], readWrittenName);
  assert.equal(first, alice);
});

test('a hint does not contain a key that ends or confirms the abbreviation', () => {
  const exact = makeCharacter('Al', 2);
  const spaced = makeCharacter('Al !', 1, { key: 'k' });
  assert.equal(hintFor(spaced, 'al', [exact, spaced], readWrittenName), 'al !');
  const withSemicolon = makeCharacter('Al;!', 1, { key: 'k' });
  assert.equal(hintFor(withSemicolon, 'al', [exact, withSemicolon], readWrittenName), null);
});

const context: QuickSwitchContext = {
  activeCharacters: [duolu, dala, makeCharacter('Default', 3)],
  getIdsByRecency: () => ['多鲁', '达拉', 'missing'],
  draftCharacterId: 'Default',
  defaultId: 'Default',
  readName,
};
const select = (source: string, overrides: Partial<QuickSwitchContext> = {}) => {
  const result = resolveQuickSwitch(source, { ...context, ...overrides });
  return result && [result.type, result.selected?.name];
};

test('semicolons count back through the recent characters, without the current one', () => {
  assert.deepEqual(select(';'), ['Recent', '多鲁']);
  assert.deepEqual(select('；；'), ['Recent', '达拉']);
  assert.deepEqual(select('.as @x; ;', { draftCharacterId: '多鲁' }), ['Recent', '达拉']);
  assert.deepEqual(select('.as @x; ;;', { draftCharacterId: '多鲁' }), ['Recent', 'Default']);
  assert.deepEqual(select(';;;'), ['Recent', undefined]);
});

test('semicolons do not select a recent character that is not shown', () => {
  const characters = Array.from({ length: MAX_SHOWN_CANDIDATES + 1 }, (_, index) =>
    makeCharacter(`Hero ${index}`, index + 1),
  );
  const select = (count: number) =>
    resolveQuickSwitch(';'.repeat(count), {
      activeCharacters: characters,
      getIdsByRecency: () => characters.map(({ id }) => id),
      draftCharacterId: null,
      defaultId: null,
      readName,
    })?.selected;
  assert.equal(select(MAX_SHOWN_CANDIDATES), characters[MAX_SHOWN_CANDIDATES - 1]);
  assert.equal(select(MAX_SHOWN_CANDIDATES + 1), undefined);
});

test('nothing is switched after a whisper command, where names are targets', () => {
  assert.equal(select('.h dl'), null);
  assert.equal(select('.h ;'), null);
  assert.equal(select('.h @alice; dl'), null);
  assert.deepEqual(select('.me dl'), ['Match', '多鲁']);
});

test('only a whole message is an abbreviation', () => {
  assert.deepEqual(select('dl'), ['Match', '多鲁']);
  assert.deepEqual(select('.as @x; .me dl'), ['Match', '多鲁']);
  for (const source of [
    '',
    'dl ',
    'dl hello',
    'hello dl',
    '.r dl',
    '.as dl',
    '.st dl',
    'dl;',
    '\ndl\n',
  ]) {
    assert.equal(select(source), null, source);
  }
});

test('the hint for each candidate is the least to type, and selects it among all characters', () => {
  const all = [
    makeCharacter('唐纳维奇神父', 1, { key: 'donavich' }),
    makeCharacter('队伍', 2, { key: 'party' }),
    duolu,
    makeCharacter('达拉', 4),
    makeCharacter('Dara-2', 5),
    makeCharacter('Alice Smith', 6),
  ].map((character, index) => ({ ...character, created: `2026-01-0${index + 1}T00:00:00Z` }));
  const hints = (query: string) => {
    const candidates = matchCharacters(query, all, readName);
    return Object.fromEntries(
      candidates.map((character) => {
        const typed = hintFor(character, query, candidates);
        if (typed != null) assert.equal(matchCharacters(typed, all, readName)[0], character, typed);
        return [character.name, typed];
      }),
    );
  };
  assert.deepEqual(hints('d'), {
    唐纳维奇神父: 'd',
    'Dara-2': 'd2',
    队伍: 'dw',
    多鲁: 'dl',
    达拉: 'dla',
  });
  assert.deepEqual(hints('多'), { 多鲁: '多' });
});

test('a namesake is told apart by its key, or not at all while pinyin is typed', () => {
  const twins = [duolu, makeCharacter('多鲁', 2, { id: 'newer', key: '多鲁二' })];
  const hint = (query: string) =>
    hintFor(twins[1]!, query, matchCharacters(query, twins, readName));
  assert.equal(hint('多'), '多鲁二');
  assert.equal(hint('dl'), 'dle');

  const sameReading = [duolu, makeCharacter('多魯', 2)];
  assert.equal(hintFor(sameReading[1]!, 'dl', sameReading), null);
});

test('the typed part of an abbreviation ignores case and syllable separators', () => {
  assert.deepEqual(splitTyped('dw', 'D'), ['d', 'w']);
  assert.deepEqual(splitTyped('dla', 'd l'), ['dl', 'a']);
  assert.deepEqual(splitTyped('alice s', 'alice '), ['alice', ' s']);
  assert.deepEqual(splitTyped('dl', 'dl'), ['dl', '']);
});

test('namesakes do not make the hints of a large space slow', () => {
  const namesakes = Array.from({ length: 100 }, (_, index) =>
    makeCharacter('单曾行长乐重单曾行长', 1, { id: String(index), key: '单曾' }),
  ).map((character, index) => ({ ...character, created: new Date(index * 1000).toISOString() }));
  const maxDurationMs = 2000;
  const start = performance.now();
  assert.equal(hintFor(namesakes[99]!, 's', namesakes), null);
  assert.ok(performance.now() - start < maxDurationMs);
});
