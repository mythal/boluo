import assert from 'node:assert/strict';
import test from 'node:test';
import type { ExprNode } from '@boluo/api';
import { describeValue } from './describe-value';
import { toSimpleText } from './entities';
import { evaluate, makeRng } from './evaluate';
import type { MessageParseEnv } from './message-parser';
import { nodeToText } from './node-to-text';
import {
  isPresetCommand,
  isTextWithoutNames,
  needsVariableEnvironment,
  parse,
  presetCallNames,
  readDotWord,
} from './parser';
import { bindRollFormula, type Preset, type Presets } from './preset';
import { parseRollFormula } from './roll-formula';
import { normalizeVariableLookupKey, type Variables } from './variables';

const variables = (values: Record<string, number>): Variables =>
  Object.fromEntries(
    Object.entries(values).map(([name, value]) => [normalizeVariableLookupKey(name), value]),
  );
const presets = (...definitions: Array<[name: string, params: string[], formula: string]>) =>
  Object.fromEntries(
    definitions.map(([name, params, source]): [string, Preset] => {
      const formula = parseRollFormula(source);
      assert.ok(formula, source);
      const data = { kind: 'formula', params: params.map((name) => ({ name })), formula } as const;
      return [normalizeVariableLookupKey(name), { name, data }];
    }),
  ) as Presets;

const env: MessageParseEnv = {
  defaultDiceFace: 20,
  variables: variables({ 聆听: 2, 五感: 3, 力量: 4, 等级: 99 }),
  presets: {
    ...presets(
      ['共鸣判定', ['等级', '判定值'], '(等级)d10s<=(判定值) s=1 f=10'],
      ['三角机构', [], '6d4s=3'],
      ['双倍', ['x'], 'x*2'],
      ['攻击', ['x'], '1d20+力量+x'],
      ['治疗', ['x'], '1d8+感知'],
      ['目标', ['x'], 'coc x'],
      ['过关', [], 'coc 60'],
      ['简单', [], 'coc 60+20'],
      ['括号过关', [], '(coc 60)'],
      ['两组', ['x'], '2#(x)d10e10s>=7'],
      ['双骰', [], '2#1d6'],
      ['括号双骰', [], '(2#1d6)'],
    ),
    [normalizeVariableLookupKey('脚本')]: { name: '脚本', data: null },
  },
};
const nodes = (source: string, environment = env): ExprNode[] => {
  const { entities, presetIssue } = parse(source, environment);
  assert.equal(presetIssue, undefined, source);
  return entities.flatMap((entity) => (entity.type === 'Expr' ? [entity.node] : []));
};
const issue = (source: string, environment = env) => parse(source, environment).presetIssue;
const expanded = (source: string, name = '共鸣判定'): ExprNode => {
  const [node] = nodes(`.r ${source}`);
  assert.ok(node?.type === 'CountRoll');
  return { ...node, name };
};
const preset = (name: string, source: string): ExprNode => {
  const [node] = nodes(`.r ${source}`);
  assert.ok(node);
  return { type: 'SubExpr', node, name };
};
const parts = (source: string) => {
  const { entities } = parse(source, env);
  return entities.map(({ type, start, len }) => [type, source.slice(start, start + len)]);
};

test('a call expands into an ordinary node that carries the name', () => {
  assert.deepEqual(nodes('.r 共鸣判定 3 7'), [expanded('3d10s<=7 s=1 f=10')]);
  assert.deepEqual(nodes('.r 三角机构'), [expanded('6d4s=3', '三角机构')]);
  assert.deepEqual(nodes('.r 目标 60'), [preset('目标', 'coc 60')]);
  assert.deepEqual(nodes('.r 简单/2'), [preset('简单', 'coc (60+20)/2')]);
  assert.deepEqual(nodes('.r 简单-10'), [preset('简单', 'coc 60+20-10')]);
  assert.deepEqual(nodes('.r 攻击 1'), [preset('攻击', '1d20+力量+1')]);
  assert.deepEqual(nodes('.r 两组 5'), [preset('两组', '2#5d10e10s>=7')]);
});

test('a call is one expression, with its name inside', () => {
  for (const [source, expected] of [
    ['.双倍 3', [['Expr', '双倍 3']]],
    [
      '.r 双倍(3) 开锁',
      [
        ['Expr', '双倍(3)'],
        ['Text', ' 开锁'],
      ],
    ],
    ['.r 过关', [['Expr', '过关']]],
    [
      '我 {双倍 3} 次',
      [
        ['Text', '我 '],
        ['Expr', '{双倍 3}'],
        ['Text', ' 次'],
      ],
    ],
    ['.r 力量+双倍 3', [['Expr', '力量+双倍 3']]],
  ] as const) {
    assert.deepEqual(parts(source), expected, source);
  }
});

test('a roll in plain text starts with the name of its preset', () => {
  const intl = {} as never;
  const text = (source: string) => toSimpleText(intl, source, parse(source, env).entities);
  assert.equal(text('我 {双倍 3} 次'), '我 双倍 🎲 次');
  assert.equal(text('{共鸣判定 3 7}'), '共鸣判定 🎲');
  assert.equal(text('{双倍 3+2}'), '双倍 🎲');
  assert.equal(text('{(攻击 3)+2}'), '攻击 🎲');
  assert.equal(text('{2#共鸣判定 3 7}'), '共鸣判定 🎲');
  assert.equal(text('{1+双倍 3}'), '🎲');
  assert.equal(text('{(1+2)}'), '🎲');
  const [node] = nodes('{攻击 1}');
  const rolled = nodeToText(intl, evaluate(node!, makeRng([1, 2, 3, 4])));
  assert.match(rolled, /^攻击\(1d20=\d+\+力量\[4\]=\d+\+1=\d+\)$/);
});

test('repeated rolls in plain text end with their total', () => {
  const text = (source: string) => {
    const [node] = nodes(source);
    assert.ok(node, source);
    return nodeToText({} as never, evaluate(node, makeRng([1, 2, 3, 4])));
  };
  const plain = text('.r 2#1d6');
  const [, first, second, total] = plain.match(/^\{1d6=(\d), 1d6=(\d)\}=(\d+)$/) ?? [];
  assert.equal(Number(first) + Number(second), Number(total), plain);
  assert.equal(text('.r 双骰'), `双骰(${plain})`);
  assert.equal(text('.r 括号双骰'), `括号双骰(${plain})`);
});

test('arguments are arithmetic, whatever the spacing', () => {
  assert.deepEqual(nodes('.r 共鸣判定 聆听 五感+聆听'), [
    expanded('(聆听)d10s<=(五感+聆听) s=1 f=10'),
  ]);
  for (const source of ['3 7-1', '3 7 - 1', '3 7 -1', '3 7- 1', '(3) (7-1)', '3(7-1)']) {
    assert.deepEqual(nodes(`.r 共鸣判定 ${source}`), [expanded('3d10s<=(7-1) s=1 f=10')], source);
  }
  assert.deepEqual(nodes('.r 共鸣判定 2 + 1 7'), [expanded('(2+1)d10s<=7 s=1 f=10')]);
});

test('a sign after a space and before a value starts the next argument', () => {
  const args = (source: string) =>
    nodes(`.r 共鸣判定 ${source}`).map((node) => {
      assert.ok(node.type === 'CountRoll', source);
      return [node.counter, node.rules[0]!.value].map((value) => describeValue(value));
    });
  for (const [source, count, target] of [
    ['3 -1', '3', '-1'],
    ['3 +1', '3', '1'],
    ['-1 7', '-1', '7'],
    ['+2 7', '2', '7'],
    ['-1 -2', '-1', '-2'],
    ['(-1) (3 -1)', '-1', '(3-1)'],
    ['(3 -1) 7', '(3-1)', '7'],
    ['3-1 7', '(3-1)', '7'],
    ['3 - 1 7', '(3-1)', '7'],
    ['3- 1 7', '(3-1)', '7'],
    ['聆听 -1', '聆听[2]', '-1'],
    // Nothing follows the last argument, so there is nothing to separate.
    ['3 聆听 -1', '3', '(聆听[2]-1)'],
    ['3 -聆听', '3', '(0-聆听[2])'],
  ] as const) {
    assert.deepEqual(args(source), [[count, target]], source);
  }
  assert.deepEqual(nodes('.r 攻击 -1'), [preset('攻击', '1d20+力量-1')]);
  assert.deepEqual(nodes('.r 攻击 +1'), [preset('攻击', '1d20+力量+1')]);
  assert.deepEqual(nodes('.r 攻击 力量 -1'), [preset('攻击', '1d20+力量+(力量-1)')]);
  for (const source of ['- 1 7', '--1 7', '-']) {
    assert.equal(issue(`.r 共鸣判定 ${source}`)?.type, 'MissingArgument', source);
  }
});

test('signs are only read in arguments', () => {
  for (const source of ['.r -1', '.r 1d20+-1', '.r coc -1']) {
    assert.ok(!JSON.stringify(nodes(source)).includes('-1'), source);
  }
});

test('brackets around the call apply arithmetic to its result', () => {
  const call = expanded('3d10s<=7 s=1 f=10');
  const group = { type: 'SubExpr', node: call } as const;
  const one = { type: 'Num', value: 1 } as const;
  assert.deepEqual(nodes('.r (共鸣判定 3 7) - 1'), [{ type: 'Binary', op: '-', l: group, r: one }]);
  assert.deepEqual(nodes('.r 1 + 共鸣判定 3 7'), [{ type: 'Binary', op: '+', l: one, r: call }]);
  assert.deepEqual(nodes('.r 2#共鸣判定 3 7'), [{ type: 'Repeat', count: 2, node: call }]);
  assert.deepEqual(nodes('.ww 共鸣判定 3 7'), [call]);
  assert.deepEqual(nodes('.rh 共鸣判定 3 7'), [call]);
});

test('arguments and results are substituted as trees, not as text', () => {
  const double = preset('双倍', '(1+2)*2');
  const ten = { type: 'Num', value: 10 } as const;
  assert.deepEqual(nodes('.r 双倍 1+2'), [double]);
  assert.deepEqual(nodes('.r 10 - 双倍 1+2'), [{ type: 'Binary', op: '-', l: ten, r: double }]);
});

test('a modifier right after a preset check changes its target', () => {
  assert.deepEqual(nodes('.r 过关+20'), [preset('过关', 'coc 60+20')]);
  assert.deepEqual(nodes('{过关+20}'), [preset('过关', 'coc 60+20')]);
});

test('a modifier after brackets around a check stays out of its target', () => {
  const l = { type: 'SubExpr', node: preset('过关', 'coc 60') } as const;
  const r = { type: 'Num', value: 20 } as const;
  assert.deepEqual(nodes('.r (过关)+20'), [{ type: 'Binary', op: '+', l, r }]);
  assert.deepEqual(nodes('.r 括号过关+20'), [
    { type: 'Binary', op: '+', l: preset('括号过关', '(coc 60)'), r },
  ]);
});

test('text after the last argument is the reason', () => {
  assert.deepEqual(parts('.r 共鸣判定 3 7 开锁'), [
    ['Expr', '共鸣判定 3 7'],
    ['Text', ' 开锁'],
  ]);
  for (const source of [
    '.r 共鸣判定 3 7 共鸣判定',
    '.r 共鸣判定 3 7，共鸣判定 3',
    '.r 1d100 共鸣判定',
    '.r 三角机构 共鸣判定',
    '.r 3d10s<=7 共鸣判定 3',
  ]) {
    assert.equal(nodes(source).filter(({ type }) => type !== 'Num').length, 1, source);
  }
  assert.equal(nodes('.r 开锁 共鸣判定 3 7').length, 1);
});

test('parameters hide states inside the formula, but not inside arguments', () => {
  assert.deepEqual(nodes('.r 共鸣判定 等级 7'), [expanded('(等级)d10s<=7 s=1 f=10')]);
  assert.deepEqual(nodes('.r 共鸣判定 3 7'), [expanded('3d10s<=7 s=1 f=10')]);
});

test('a preset named like a check command is called after .r', () => {
  for (const name of ['ra', 'rc', 'c']) {
    const environment = { ...env, presets: presets([name, ['Level'], '(level)d10e10s>=8']) };
    const [node] = nodes(`.r ${name} 5`, environment);
    assert.ok(node?.type === 'CountRoll', name);
    assert.equal(node.name, name);
  }
});

test('names match without regard to case', () => {
  const environment = { ...env, presets: presets(['Reso', ['Level'], '(level)d10e10s>=8']) };
  const [node] = nodes('.r reSO 5', environment);
  assert.ok(node?.type === 'CountRoll');
  assert.equal(node.name, 'Reso');
  assert.deepEqual(node.counter, { type: 'Num', value: 5 });
});

test('a call that cannot be rolled says what is missing', () => {
  const preset = '共鸣判定';
  for (const [source, expected] of [
    ['共鸣判定', { type: 'MissingArgument', parameter: '等级' }],
    ['共鸣判定 - 1', { type: 'MissingArgument', parameter: '等级' }],
    ['共鸣判定 3', { type: 'MissingArgument', parameter: '判定值' }],
    ['共鸣判定 3 - 1', { type: 'MissingArgument', parameter: '判定值' }],
    ['共鸣判定 3，7', { type: 'MissingArgument', parameter: '判定值' }],
    ['(共鸣判定 3) - 1', { type: 'MissingArgument', parameter: '判定值' }],
    ['1d6 + 共鸣判定 3', { type: 'MissingArgument', parameter: '判定值' }],
    ['开锁 共鸣判定 3', { type: 'MissingArgument', parameter: '判定值' }],
    ['共鸣判定 3 开锁', { type: 'MissingPresetState', state: '开锁', parameter: '判定值' }],
    ['共鸣判定 3 7+开锁', { type: 'MissingPresetState', state: '开锁', parameter: '判定值' }],
    ['共鸣判定 1d6 7', { type: 'InvalidArgument', parameter: '等级' }],
    ['(共鸣判定 1d6 7) - 1', { type: 'InvalidArgument', parameter: '等级' }],
    ['共鸣判定 d6 7', { type: 'InvalidArgument', parameter: '等级' }],
    ['共鸣判定 3 (1+d6)', { type: 'InvalidArgument', parameter: '判定值' }],
    ['共鸣判定 3 123456', { type: 'InvalidArgument', parameter: '判定值' }],
    ['双倍 1.5', { type: 'InvalidArgument', preset: '双倍', parameter: 'x' }],
    ['双倍 1．5', { type: 'InvalidArgument', preset: '双倍', parameter: 'x' }],
    ['双倍 1+0.5', { type: 'InvalidArgument', preset: '双倍', parameter: 'x' }],
    ['共鸣判定 1.5 7', { type: 'InvalidArgument', parameter: '等级' }],
    ['共鸣判定 三角机构 7', { type: 'InvalidArgument', parameter: '等级' }],
    ['共鸣判定 双倍 3 7', { type: 'InvalidArgument', parameter: '等级' }],
    ['(共鸣判定 3 7', { type: 'UnreadableCall' }],
    ['(共鸣判定 3 7 开锁) - 1', { type: 'UnreadableCall' }],
    [`共鸣判定 3 ${'1+'.repeat(80)}1`, { type: 'TooComplexPreset' }],
  ] as const) {
    for (const command of ['.r', '.ww']) {
      assert.deepEqual(issue(`${command} ${source}`), { preset, ...expected }, source);
      const { entities } = parse(`${command} ${source}`, env);
      assert.ok(
        !entities.some((entity) => entity.type === 'Expr' && entity.node.type === 'Unknown'),
        source,
      );
    }
  }
  assert.deepEqual(issue('.r 治疗 1'), {
    type: 'MissingPresetState',
    preset: '治疗',
    state: '感知',
    parameter: null,
  });
  assert.deepEqual(issue('.r 脚本 1'), { type: 'UnsupportedPreset', preset: '脚本' });
});

test('a sentence may end after an argument', () => {
  for (const rest of ['.', '. 然后', '。5 个人']) {
    assert.deepEqual(nodes(`.r 双倍 1${rest}`)[0], nodes('.r 双倍 1')[0], rest);
  }
});

test('without states, only what a call uses has to exist', () => {
  const stateless = { ...env, variables: undefined };
  assert.equal(nodes('.r 共鸣判定 3 7', stateless).length, 1);
  assert.equal(issue('.r 共鸣判定 聆听 7', stateless)?.type, 'MissingPresetState');
  assert.equal(issue('.r 攻击 1', stateless)?.type, 'MissingPresetState');
});

test('text outside a roll command only calls a preset in braces', () => {
  const withoutPresets = { ...env, presets: undefined };
  for (const source of [
    '共鸣判定 3 7',
    '共鸣判定 3',
    '.me 共鸣判定 3',
    '.ra 共鸣判定 3',
    '.r 1d100 共鸣判定 3',
    '.r `共鸣判定 3`',
    '.r 进行共鸣判定 3',
    '.st 共鸣判定 3',
  ]) {
    assert.deepEqual(parse(source, env), parse(source, withoutPresets), source);
  }
});

test('braces call a preset anywhere in a message', () => {
  const roll = expanded('共鸣判定 3 7');
  for (const source of [
    '我想做 {共鸣判定 3 7}',
    '【共鸣判定 3 7】开锁',
    '.me 试着开锁｛共鸣判定 3 7｝',
    '.r {共鸣判定 3 7} 开锁',
    '.r 1d100 共鸣判定 {共鸣判定 3 7}',
    '.ra 60 {共鸣判定 3 7}',
    '.r `共鸣判定 3` {共鸣判定 3 7}',
  ]) {
    assert.deepEqual(nodes(source).at(-1), roll, source);
  }
  assert.deepEqual(nodes('{共鸣判定 3 7}，再来 {共鸣判定 3 7}'), [roll, roll]);
  assert.deepEqual(parts('砍 {(双倍 3)+1} 下'), [
    ['Text', '砍 '],
    ['Expr', '{(双倍 3)+1}'],
    ['Text', ' 下'],
  ]);
});

test('a call in braces that cannot be rolled says why, and stays as text', () => {
  const preset = '共鸣判定';
  for (const [source, expected] of [
    ['做 {共鸣判定}', { type: 'MissingArgument', parameter: '等级' }],
    ['{共鸣判定 3 7} {共鸣判定 3}', { type: 'MissingArgument', parameter: '判定值' }],
    ['{共鸣判定 3 7 开锁}', { type: 'UnreadableCall' }],
    ['{共鸣判定 3 7} {共鸣判定 3 7 开锁}', { type: 'UnreadableCall' }],
    ['.r 双倍 3 {(共鸣判定 3 7}', { type: 'UnreadableCall' }],
  ] as const) {
    assert.deepEqual(issue(source), { preset, ...expected }, source);
    const { entities } = parse(source, env);
    assert.ok(!entities.some((entity) => entity.type === 'Expr' && entity.node.type === 'Unknown'));
  }
  assert.equal(issue('他说 {笑死 共鸣判定}'), undefined);
});

test('a call without all arguments tells which are missing, and keeps the text around it', () => {
  const show = (source: string) =>
    (parse(source, env).partialCalls ?? []).map(({ before, after, preset, params }) => {
      const args = params.map(({ name, text }) => `${text ?? '??'}(${name})`);
      return `${before}[${[preset, ...args].join(' ')}]${after}`;
    });
  for (const [source, expected] of [
    ['.r 共鸣判定', ['[共鸣判定 ??(等级) ??(判定值)]']],
    ['.r 共鸣判定 ', ['[共鸣判定 ??(等级) ??(判定值)] ']],
    ['做 {共鸣判定} 吧', ['[共鸣判定 ??(等级) ??(判定值)]']],
    ['做 {共鸣判定 聆听+1} 吧', ['[共鸣判定 聆听+1(等级) ??(判定值)]']],
    ['.r (共鸣判定 3) - 1', ['([共鸣判定 3(等级) ??(判定值)]) - 1']],
    ['{1d6 + (共鸣判定 3)}', ['1d6 + ([共鸣判定 3(等级) ??(判定值)])']],
    [
      '{共鸣判定} {共鸣判定 3}',
      ['[共鸣判定 ??(等级) ??(判定值)]', '[共鸣判定 3(等级) ??(判定值)]'],
    ],
    ['{共鸣判定 1d6 7}', ['[共鸣判定 ??(等级) ??(判定值)] 1d6 7']],
    ['{共鸣判定 开锁 7}', ['[共鸣判定 ??(等级) 7(判定值)]']],
    ['{共鸣判定 3 7}', []],
    ['{共鸣判定 3 7 开锁}', []],
    ['{脚本}', []],
  ] as const) {
    assert.deepEqual(show(source), expected, source);
  }
});

test('a dot before a preset rolls it, unless a command reads the message', () => {
  for (const source of ['.共鸣判定 3 7', '。共鸣判定 3 7', ' .共鸣判定 3 7', '.in .共鸣判定 3 7']) {
    assert.deepEqual(nodes(source), nodes('.r 共鸣判定 3 7'), source);
    assert.equal(parse(source, env).isRoll, true, source);
  }
  const secret = parse('.h .共鸣判定 3 7', env);
  assert.ok(secret.isRoll && secret.whisper);
  assert.deepEqual(parse('.三角机构 开锁', env).modifiers, [{ type: 'Roll', start: 0, len: 1 }]);
  assert.deepEqual(parts('.三角机构 开锁'), [
    ['Expr', '三角机构'],
    ['Text', ' 开锁'],
  ]);
  assert.equal(issue('.共鸣判定 3')?.type, 'MissingArgument');
  for (const source of ['.共鸣判定吧 3 7', '. 共鸣判定 3 7', '..共鸣判定 3 7', '.开锁', '.d20']) {
    const { isRoll, entities } = parse(source, env);
    assert.equal(isRoll, false, source);
    assert.ok(!entities.some(({ type }) => type === 'Expr'), source);
  }
  for (const [name, expected] of [
    ['技能', true],
    ['sc', true],
    ['insane', true],
    ['mental', true],
    ['wwx', true],
    // `.r` needs no space after it.
    ['rage', false],
    ['rc', false],
    ['me', false],
    ['hr', false],
  ] as const) {
    assert.equal(isPresetCommand(`.${name} 5`, name), expected, name);
  }
  // `.st` also needs no space, but only before a complete update.
  assert.equal(isPresetCommand('.stunt', 'stunt'), true);
  assert.equal(isPresetCommand('.stunt 5', 'stunt'), false);
});

test('names that may call a preset are known before presets are loaded', () => {
  for (const [source, expected] of [
    ['.r 共鸣判定 3 7', ['共鸣判定']],
    ['.r (共鸣判定 聆听 7) - 1', ['共鸣判定', '聆听']],
    ['.r (共鸣判定 3 7) - 1', ['共鸣判定']],
    ['.r 1d100 共鸣判定', []],
    ['.r 3d10s<=7', []],
    ['共鸣判定 3 7', []],
    ['开锁 {共鸣判定 3 7}', ['共鸣判定']],
    ['.r 1d100 开锁 {共鸣判定 3 7}', ['共鸣判定']],
    ['.st 共鸣判定 3', []],
    ['.共鸣判定 3 7', ['共鸣判定']],
    ['.in 。共鸣判定 聆听 7', ['共鸣判定']],
    ['.me 共鸣判定', []],
    ['...共鸣判定', []],
  ] as const) {
    assert.deepEqual(presetCallNames(source), expected, source);
    if (expected.length > 0) assert.equal(needsVariableEnvironment(source), true, source);
  }
});

test('only messages without dice or commands may be meant as text', () => {
  for (const source of ['.hello', '{note}', '{note} 1d20']) {
    assert.equal(isTextWithoutNames(source), true, source);
  }
  for (const source of ['{1d20+hp}', '{$[hp]}', '.me HP: {$[hp]}', '.r hello', '.st hp 3']) {
    assert.equal(isTextWithoutNames(source), false, source);
  }
});

test('adding a negative number is written as a subtraction', () => {
  const read = () => ({ type: 'Num', value: -1 }) as const;
  assert.deepEqual(bindRollFormula(parseRollFormula('5+x')!, read), nodes('.r 5-1')[0]);
  assert.deepEqual(bindRollFormula(parseRollFormula('5-x')!, read), nodes('.r 5+1')[0]);
});

test('a word after a dot is a command, a command that text runs into, or neither', () => {
  const roll = (name: string): Preset => {
    const formula = parseRollFormula('1d20');
    assert.ok(formula);
    return { name, data: { kind: 'formula', params: [], formula } };
  };
  const presets: Presets = {
    [normalizeVariableLookupKey('strike')]: roll('strike'),
    [normalizeVariableLookupKey('ritual')]: roll('ritual'),
  };
  const variables: Variables = { [normalizeVariableLookupKey('str')]: 5 };
  const read = (words: string) =>
    words.split(' ').map((word) => readDotWord(word, { variables, presets }));
  assert.ok(
    read('r ra rd r2 r1d6 ww me ra侦查 rstrike rstr sthp5').every((kind) => kind === 'Command'),
  );
  assert.ok(read('rit ritual rage ran rush').every((kind) => kind === 'CommandRunIntoText'));
  assert.ok(read('strike mex 攻击 status').every((kind) => kind === 'NotCommand'));
});

test('a preset that yields to states still applies where a state cannot be read', () => {
  const yielding = (name: string, params: string[], source: string): Preset => {
    const formula = parseRollFormula(source);
    assert.ok(formula, source);
    return {
      name,
      data: { kind: 'formula', params: params.map((name) => ({ name })), formula },
      yieldsToState: true,
    };
  };
  const sharedEnv: MessageParseEnv = {
    defaultDiceFace: 20,
    variables: variables({ 共鸣判定: 12, 过关: 60, 加值: 5, 旧: 50 }),
    presets: {
      [normalizeVariableLookupKey('共鸣判定')]: yielding(
        '共鸣判定',
        ['等级', '判定值'],
        '(等级)d10s<=(判定值) s=1 f=10',
      ),
      [normalizeVariableLookupKey('过关')]: yielding('过关', [], 'coc 过关'),
      [normalizeVariableLookupKey('加值')]: yielding('加值', ['x'], '1d20+x'),
      [normalizeVariableLookupKey('旧')]: { name: '旧', data: null, yieldsToState: true },
    },
  };

  assert.deepEqual(nodes('.共鸣判定 3 7', sharedEnv), [expanded('3d10s<=7 s=1 f=10')]);
  const missing = parse('.共鸣判定', sharedEnv);
  assert.equal(missing.presetIssue?.type, 'MissingArgument');
  assert.equal(missing.partialCalls?.length, 1);

  const spot = nodes('.r coc 过关', sharedEnv)[0]!;
  const expectedSpot: ExprNode = { type: 'SubExpr', node: spot, name: '过关' };
  assert.deepEqual(nodes('.过关', sharedEnv), [expectedSpot]);
  const [sum] = nodes('.过关+过关', sharedEnv);
  assert.ok(sum?.type === 'SubExpr' && sum.name === '过关' && sum.node.type === 'CocRoll');
  assert.deepEqual(sum.node.target, {
    type: 'Binary',
    op: '+',
    l: { type: 'Variable', name: '过关', value: 60 },
    r: { type: 'Variable', name: '过关', value: 60 },
  });

  assert.deepEqual(nodes('.共鸣判定 共鸣判定 7', sharedEnv), [
    {
      ...expanded('12d10s<=7 s=1 f=10'),
      counter: { type: 'Variable', name: '共鸣判定', value: 12 },
    },
  ]);
  assert.deepEqual(nodes('{共鸣判定 3 7}', sharedEnv), [expanded('3d10s<=7 s=1 f=10')]);
  assert.deepEqual(nodes('{共鸣判定 -1 7}', sharedEnv), [
    { ...expanded('1d10s<=7 s=1 f=10'), counter: { type: 'Num', value: -1 } },
  ]);
  const [bonusCmd] = nodes('.加值 -1', sharedEnv);
  assert.ok(bonusCmd?.type === 'SubExpr' && bonusCmd.name === '加值');
  const [bonusState] = nodes('{加值 -1}', sharedEnv);
  assert.deepEqual(bonusState, {
    type: 'Binary',
    op: '-',
    l: { type: 'Variable', name: '加值', value: 5 },
    r: { type: 'Num', value: 1 },
  });
  const [statePlusPreset] = nodes('{共鸣判定 + 共鸣判定 3 7}', sharedEnv);
  assert.ok(statePlusPreset?.type === 'Binary' && statePlusPreset.op === '+');
  assert.deepEqual(statePlusPreset.l, { type: 'Variable', name: '共鸣判定', value: 12 });
  assert.deepEqual(statePlusPreset.r, expanded('3d10s<=7 s=1 f=10'));

  const partialInBraces = parse('{共鸣判定 3}', sharedEnv);
  assert.equal(partialInBraces.presetIssue?.type, 'MissingArgument');
  assert.equal(partialInBraces.partialCalls?.length, 1);

  const [wrapped] = nodes('.r (共鸣判定 3 7) - 1', sharedEnv);
  assert.ok(wrapped?.type === 'Binary' && wrapped.l.type === 'SubExpr');
  assert.deepEqual(wrapped.l.node, expanded('3d10s<=7 s=1 f=10'));

  for (const [source, name, value] of [
    ['{共鸣判定}', '共鸣判定', 12],
    ['{过关}', '过关', 60],
    ['.r 共鸣判定', '共鸣判定', 12],
  ] as const) {
    assert.deepEqual(nodes(source, sharedEnv), [{ type: 'Variable', name, value }], source);
  }
  assert.deepEqual(nodes('.r 共鸣判定 3 7', sharedEnv)[0], {
    type: 'Variable',
    name: '共鸣判定',
    value: 12,
  });
  const [braceSum] = nodes('{共鸣判定 + 1}', sharedEnv);
  assert.ok(braceSum?.type === 'Binary' && braceSum.l.type === 'Variable');
  const [rollSum] = nodes('.r 1d20 + 过关', sharedEnv);
  assert.ok(rollSum?.type === 'Binary' && rollSum.r.type === 'Variable');
  const [pool] = nodes('.r (过关)d10s>=8', sharedEnv);
  assert.ok(pool?.type === 'CountRoll' && pool.counter.type === 'Variable');

  for (const text of [
    '{过关 很高}',
    '你的{过关：60}不错',
    '{过关＋1}',
    '{共鸣判定 很高}',
    '你的{共鸣判定：12}不错',
    '{共鸣判定＋1}',
    '{旧 很高}',
    '你的{旧：50}不错',
    '{旧＋1}',
    '{旧 1.5}',
  ]) {
    const parsed = parse(text, sharedEnv);
    assert.equal(parsed.presetIssue, undefined, text);
    assert.ok(
      parsed.entities.every((entity) => entity.type === 'Text'),
      text,
    );
  }

  assert.deepEqual(nodes('{旧}', sharedEnv), [{ type: 'Variable', name: '旧', value: 50 }]);
  assert.deepEqual(nodes('{旧 -1}', sharedEnv), [
    {
      type: 'Binary',
      op: '-',
      l: { type: 'Variable', name: '旧', value: 50 },
      r: { type: 'Num', value: 1 },
    },
  ]);
  assert.deepEqual(nodes('.r 旧 3 7', sharedEnv)[0], { type: 'Variable', name: '旧', value: 50 });
  for (const call of ['.旧', '{旧 3 7}', '{旧 -1 7}', '{旧 1d6+2}', '{旧 旧}']) {
    assert.deepEqual(
      parse(call, sharedEnv).presetIssue,
      { type: 'UnsupportedPreset', preset: '旧' },
      call,
    );
  }
  assert.deepEqual(presetCallNames('{旧}', sharedEnv), []);
  assert.deepEqual(presetCallNames('{旧 很高}', sharedEnv), []);
  assert.deepEqual(presetCallNames('{旧 3 7}', sharedEnv), ['旧']);
});
