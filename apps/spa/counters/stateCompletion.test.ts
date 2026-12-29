import assert from 'node:assert/strict';
import test from 'node:test';
import {
  type MessageParseEnv,
  normalizeVariableLookupKey,
  parse,
  parseRollFormula,
} from '@boluo/interpreter';
import { readName } from '../names/reading';
import { usedNames } from './recent-states';
import {
  completeState,
  confirmState,
  isWorthShowing,
  matchStates,
  pickState,
  type StateContext,
  stateHints,
  type StateSuggestion,
} from './stateCompletion';

const state = (key: string, aliases: string[] = [], name = key): StateSuggestion => ({
  key,
  name,
  aliases,
  value: 50,
  max: null,
});
const STATES = [
  state('HP', ['体力']),
  state('力量', ['str']),
  state('敏捷'),
  state('灵感'),
  state('射击:手枪'),
  state('d6'),
  state('speed'),
];
const formula = parseRollFormula('d20+a+b')!;
const presets = {
  byName: {
    [normalizeVariableLookupKey('攻击')]: {
      name: '攻击',
      data: { kind: 'formula' as const, params: [{ name: 'a' }, { name: 'b' }], formula },
    },
  },
  variables: {},
  isIncomplete: false,
};
const context = (options: Partial<StateContext> = {}): StateContext => ({
  isEditing: false,
  states: STATES,
  recentStateKeys: [],
  presets,
  readName,
  ...options,
});

/** `|` is the caret. */
const readMarked = (marked: string): [source: string, caret: number] => [
  marked.replace('|', ''),
  marked.indexOf('|'),
];
const match = (marked: string, options?: Partial<StateContext>) =>
  matchStates(...readMarked(marked), context(options));
const confirm = (marked: string, options?: Partial<StateContext>) => {
  const completion = confirmState(...readMarked(marked), context(options))?.completion;
  if (completion == null) return null;
  const { source, caret } = completion;
  return `${source.slice(0, caret)}|${source.slice(caret)}`;
};

test('every state is listed before a name is typed, the recent ones first', () => {
  const listed = match('.st |', { recentStateKeys: ['灵感'] });
  assert.deepEqual(
    listed?.states.map(({ key }) => key),
    ['灵感', 'HP', '力量', '敏捷', '射击:手枪', 'd6', 'speed'],
  );
  assert.equal(listed.selected, null);
  for (const source of ['.r |', '.r d20+|', '.st hp-3 |', '.攻击 |']) {
    assert.equal(match(source), null, source);
  }
});

test('space completes a name, and leaves what follows alone', () => {
  for (const [written, expected] of [
    ['.st li |', '.st 力量 |'],
    ['.st力 |', '.st 力量 |'],
    ['.st 力量60mj |', '.st 力量60 敏捷 |'],
    ['.st hp-li |', '.st hp-力量 |'],
    ['.st li | 60', '.st 力量 |60'],
    ['.st sj |', '.st $[射击:手枪] |'],
    ['.r d20+sj |', '.r d20+$[射击:手枪] |'],
    ['.r (d20+li |)', '.r (d20+力量 |)'],
    ['.r li |\n门', '.r 力量 |\n门'],
    ['.ra侦 |', null],
    ['.ra力 |', '.ra 力量 |'],
    ['.攻击 li |', '.攻击 力量 |'],
    ['{li |', '{力量 |'],
    ['{li |}', '{力量 |}'],
    ['{攻击 li |', '{攻击 力量 |'],
    ['{li |+2}', '{力量 |+2}'],
    ['.st d |', '.st $[d6] |'],
    ['.st hp5 d |', '.st hp5, $[d6] |'],
    ['.st zz |', null],
    ['.r d20 li |', null],
  ] as const) {
    assert.equal(confirm(written), expected, written);
  }
});

test('nothing is offered inside a name that has to be quoted', () => {
  const states = [state('spot-hidden')];
  assert.equal(match('.ra spot-h|idden', { states }), null);
  assert.equal(match('.ra spot-h|+5', { states })?.selected?.key, 'spot-hidden');
});

test('a state named like dice is not read as the value of the one before it', () => {
  for (const key of ['dF', 'd%', 'D%']) {
    assert.equal(confirm('.st hp5 d |', { states: [state(key)] }), `.st hp5, $[${key}] |`);
    const { stateCommand } = parse(`.st hp5, $[${key}] -2`);
    assert.ok(stateCommand?.command?.type === 'Update');
    assert.deepEqual(
      stateCommand.command.assignments.map(({ name }) => name),
      ['hp', key],
    );
  }
});

test('a typed space is kept, and choosing a state adds none in front of other text', () => {
  const pick = (marked: string) =>
    pickState(...readMarked(marked), match(marked)!, '力量', { presets }).source;
  assert.equal(confirm('.攻击 li |-1'), '.攻击 力量 |-1');
  assert.equal(pick('.攻击 li|-1'), '.攻击 力量-1');
  assert.equal(confirm('.r (li |)+5'), '.r (力量 |)+5');
  assert.equal(confirm('.st li | 5'), '.st 力量 |5');
});

test('the closing brace completes a name and is written once', () => {
  assert.equal(confirm('有 {li}|'), '有 {力量}|');
  assert.equal(confirm('有 {li}|}了'), '有 {力量}|了');
  assert.equal(confirm('【li】|'), '【力量】|');
  assert.equal(confirm('{li】|'), null);
  assert.equal(confirm('.st li}|'), null);
});

test('choosing a state closes the braces only if they are open', () => {
  const pick = (marked: string) =>
    pickState(...readMarked(marked), match(marked)!, '力量', { presets }).source;
  assert.equal(pick('{li|'), '{力量}');
  assert.equal(pick('{li|}'), '{力量}');
  assert.equal(pick('{li|+2}'), '{力量+2}');
  assert.equal(pick('{li| 和 {hp}'), '{力量} 和 {hp}');
});

test('a name that has to be quoted is not taken for a longer one', () => {
  const states = [state('spot-hitting'), state('spot-hit'), state('侦查', ['spot-hi'])];
  assert.equal(confirm('.st del spot-hit |', { states }), '.st del $[spot-hit] |');
  assert.equal(confirm('.st del spot-hi |', { states }), '.st del 侦查 |');
  assert.equal(confirm('.st del spot-h |', { states }), '.st del $[spot-hitting] |');
});

test('a name that has to be quoted can be spelled out', () => {
  const states = [
    ...STATES,
    state('spot-hidden'),
    state('HP-cur'),
    state('HP-力量'),
    state('HP-10'),
    state('HP:10'),
    state('熟练-10'),
  ];
  for (const [written, expected] of [
    ['.ra spot-hidden |', '.ra $[spot-hidden] |'],
    ['.ra spot-h |', '.ra $[spot-hidden] |'],
    ['.st spot-hidden |', '.st $[spot-hidden] |'],
    ['.st del spot-hidden |', '.st del $[spot-hidden] |'],
    ['.r d20+spot-hidden |', '.r d20+$[spot-hidden] |'],
    ['.r d20+射击:手 |', '.r d20+$[射击:手枪] |'],
    ['{spot-hidden}|', '{$[spot-hidden]}|'],
    ['.r d20 spot-hidden |', null],
    ['.st HP- |', null],
    ['.st HP-1 |', null],
    ['.st HP:1 |', null],
    ['.r d20+HP-1 |', null],
    ['.st 熟练-1 |', '.st $[熟练-10] |'],
    ['.r HP-力量 |', null],
    ['spot-hidden |', null],
  ] as const) {
    assert.equal(confirm(written, { states }), expected, written);
  }
});

test('a full name is kept, even if its punctuation is written in another width', () => {
  const states = [state('射击:手枪'), state('射击：手枪弹药')];
  assert.equal(confirm('.st 射击：手枪 |', { states }), null);
});

test('an assignment is kept, even if a longer name starts with it', () => {
  const states = [...STATES, state('HP50')];
  assert.equal(confirm('.st hp5 |', { states }), null);
  assert.equal(confirm('.st 敏捷3 hp5 |', { states }), null);
  assert.equal(confirm('.st del hp5 |', { states }), '.st del $[HP50] |');
});

test('words that already mean something are left as they are', () => {
  const states = [
    ...STATES,
    state('del'),
    state('show2'),
    state('coc7'),
    state('攻击力'),
    state('w2'),
  ];
  for (const source of [
    '.st hp |',
    '.st STR |',
    '.st del |',
    '.st show |',
    '.r coc |',
    '.r w |',
    '.r 攻击 |',
    '{str}|',
  ]) {
    assert.equal(confirm(source, { states }), null, source);
  }
});

test('names are not guessed where a preset may be missing', () => {
  const incomplete = { presets: { ...presets, isIncomplete: true } };
  assert.equal(confirm('.r li |', incomplete), null);
  assert.equal(confirm('.st li |', incomplete), '.st 力量 |');
  assert.equal(confirm('.ra li |', incomplete), '.ra 力量 |');
});

test('a state named like a preset is still read as a state', () => {
  assert.equal(confirm('.r 攻 |', { states: [state('攻击')] }), '.r $[攻击] |');
  assert.equal(confirm('.ra 攻 |', { states: [state('攻击')] }), '.ra 攻击 |');
});

test('states cannot be changed while editing a message', () => {
  assert.equal(match('.st |', { isEditing: true }), null);
  assert.ok(match('{|', { isEditing: true }));
});

test('hints select the state they are shown for', () => {
  const hints = stateHints(match('.st l|')!, context());
  assert.deepEqual(
    [...hints],
    [
      ['力量', 'l'],
      ['灵感', 'lg'],
    ],
  );
});

test('a finished name is only worth showing if others match too', () => {
  assert.equal(isWorthShowing(match('.st 力量|')!), false);
  const states = [...STATES, state('力量上限')];
  assert.equal(isWorthShowing(match('.st 力量|', { states })!), true);
});

test('what is completed is read as the chosen state, wherever it is written', () => {
  const known: MessageParseEnv = {
    defaultDiceFace: 20,
    presets: presets.byName,
    variables: Object.fromEntries(STATES.map(({ key }) => [normalizeVariableLookupKey(key), 50])),
  };
  const places = [
    ['.st |', '5'],
    ['.st |', '-3'],
    ['.st |', '+1d6'],
    ['.st |', ''],
    ['.st力|', '5'],
    ['.st HP5|', '7'],
    ['.st HP5 |', '7'],
    ['.st HP5\n|', '7'],
    ['.st HP5\n.st |', '7'],
    ['.st HP5, |', '7'],
    ['.st HP 5 |', '7'],
    ['.st HP-3 |', '-7'],
    ['.st 力量60敏|', '70'],
    ['.st HP:5/9, |', '= 3'],
    ['.st HP=|', '/2'],
    ['.st HP-(1d6+|', '+1)'],
    ['.st del |', ''],
    ['.st show HP |', ''],
    ['.r |', '+2'],
    ['.r d20+|', ' 门'],
    ['.ra |', '门'],
    ['.ra力|', '门'],
    ['.r (d20+|)', ''],
    ['.攻击 |', '3'],
    ['.攻击 3 |', ' 门'],
    ['{|', ''],
    ['前 {d20+|} 后 {HP}', ''],
    ['.r d20 {|', ' 后'],
  ] as const;
  for (const [marked, next] of places) {
    const [source, caret] = readMarked(marked);
    const input =
      matchStates(source, caret, context())?.input ??
      matchStates(`${source.slice(0, caret)}li${source.slice(caret)}`, caret + 2, context())?.input;
    assert.ok(input, marked);
    for (const { key } of STATES) {
      const completion = completeState(source, caret, input, key, {
        presets,
        closesBrace: true,
      });
      const written =
        completion.source.slice(0, completion.caret) +
        next +
        completion.source.slice(completion.caret);
      const label = `${marked} ${key} ${next}: ${written}`;
      assert.ok(written.startsWith(source.slice(0, input.start).trimEnd()), label);
      assert.ok(written.endsWith(source.slice(caret)), label);
      const parsed = parse(written, known);
      assert.equal(parsed.presetIssue, undefined, label);
      assert.equal(parsed.stateCommand?.diagnostic, undefined, label);
      assert.ok(usedNames(parsed).includes(key), label);
    }
  }
});
