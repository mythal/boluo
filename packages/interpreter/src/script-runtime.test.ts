import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import type { DiceExprNode, Operator, ScriptArg } from '@boluo/api';
import { createQuickJsEngine } from '@boluo/script-engine';
import type { ScriptOutcome } from './script';
import { runScript, type ScriptRequest } from './script-runtime';

const require = createRequire(import.meta.resolve('@boluo/script-engine'));
const wasm = await readFile(require.resolve('quickjs-wasi/quickjs.wasm'));
const engine = createQuickJsEngine(await WebAssembly.compile(wasm));

const request: ScriptRequest = { apiVersion: 1, args: [], states: [], seed: [1, 2, 3, 4] };
const run = (body: string, options: Partial<ScriptRequest> = {}) =>
  runScript(engine, `function roll({ args, states }) {\n${body}\n}`, { ...request, ...options });
const done = async (...args: Parameters<typeof run>) => {
  const outcome = await run(...args);
  assert.ok(outcome.type === 'Done', JSON.stringify(outcome));
  return outcome;
};
const failure = (outcome: ScriptOutcome) => {
  assert.ok(outcome.type === 'Failed', JSON.stringify(outcome));
  return outcome.failure;
};
const damage: ScriptArg = {
  name: 'damage',
  type: 'dice',
  value: {
    type: 'Binary',
    op: '+',
    l: { type: 'Roll', counter: 2, face: 6 },
    r: { type: 'Num', value: 3 },
  },
};

// These come from sent messages, so they must stay the same in every later version.
test('a fixed seed always gives the same dice', async () => {
  const { value, summary } = await done(
    'return { value: rollDice(8, 10).concat(rollDice(2, 1000)).length };',
  );
  assert.equal(value, 10);
  assert.deepEqual(
    summary.map((inline) => inline.type === 'die' && inline.value),
    [4, 3, 10, 9, 7, 2, 6, 10, 417, 435],
  );
  const roll = await done(
    `const { total, dice } = rollArg(args.damage);
    return { value: total, summary: [args.damage.text, JSON.stringify(dice)] };`,
    { args: [damage] },
  );
  assert.equal(roll.value, 10);
  assert.deepEqual(roll.summary, [
    { type: 'text', text: '2d6+3' },
    { type: 'text', text: '[{"value":4,"faces":6},{"value":3,"faces":6}]' },
  ]);
});

test('the script gets numbers, states and dice by name', async () => {
  const { value, summary } = await done(
    'return { value: args.bonus + states.san, summary: [String(maxArg(args.damage))] };',
    {
      args: [damage, { name: 'bonus', type: 'number', value: { type: 'Num', value: 2 } }],
      states: [{ name: 'san', value: 60 }],
    },
  );
  assert.equal(value, 62);
  assert.deepEqual(summary, [{ type: 'text', text: '15' }]);
});

test('the maximum of a dice argument covers every operator', async () => {
  const roll = { type: 'Roll', counter: 1, face: 6 } as const;
  const num = (value: number) => ({ type: 'Num', value }) as const;
  const cases: Array<[Operator, DiceExprNode, DiceExprNode, number]> = [
    ['-', num(10), roll, 9],
    ['×', roll, { type: 'FateRoll' }, 24],
    ['÷', num(12), roll, 12],
    ['÷', num(12), num(0), 0],
    ['+', { type: 'Roll', counter: 4, face: 6, filter: ['HIGH', 3] }, num(1), 19],
  ];
  for (const [op, l, r, expected] of cases) {
    const arg: ScriptArg = { name: 'x', type: 'dice', value: { type: 'Binary', op, l, r } };
    assert.equal(
      (await done('return { value: maxArg(args.x) };', { args: [arg] })).value,
      expected,
    );
  }
});

test('the maximum of a division by dice that may be zero is an error', async () => {
  const roll = { type: 'Roll', counter: 1, face: 6 } as const;
  const num = (value: number) => ({ type: 'Num', value }) as const;
  // 4 * d6 - 6 is never 1, and 4 * d6 - 4 is zero but never 1.
  for (const offset of [6, 4]) {
    const value: DiceExprNode = {
      type: 'Binary',
      op: '÷',
      l: num(12),
      r: {
        type: 'Binary',
        op: '-',
        l: { type: 'Binary', op: '×', l: num(4), r: roll },
        r: num(offset),
      },
    };
    const outcome = await run('return { value: maxArg(args.x) };', {
      args: [{ name: 'x', type: 'dice', value }],
    });
    assert.equal(failure(outcome).type, 'Error');
  }
});

test('misused helpers are errors with a line number', async () => {
  for (const code of ['rollDice(1.5, 6)', 'rollDice(257, 6)', 'rollDice(1, 0)', 'rollArg(1)']) {
    const error = failure(await run(`\nreturn { value: ${code} };`));
    assert.ok(error.type === 'Error', code);
    assert.equal(error.line, 3);
  }
  assert.equal(
    failure(await run('for (let i = 0; i < 5; i++) rollDice(256, 6); return { value: 1 };')).type,
    'Error',
  );
});

test('elements of a later version turn into text', async () => {
  const { summary, detail } = await done(`return {
    value: 1,
    summary: [{ type: 'badge', text: 'New' }, { type: 'image' }, { type: 'tag', text: 'x', tone: 'blue' }],
    detail: [{ type: 'chart', text: 'Chart' }],
  };`);
  assert.deepEqual(summary, [
    { type: 'text', text: 'New' },
    { type: 'text', text: '[image]' },
    { type: 'tag', text: 'x' },
  ]);
  assert.deepEqual(detail, [{ type: 'line', content: [{ type: 'text', text: 'Chart' }] }]);
});

test('invalid results say what is wrong', async () => {
  const states = [{ name: 'san', value: 60 }];
  for (const [result, message] of [
    ['undefined', /The result must be an object/],
    ['{}', /value must be a number/],
    ['{ value: NaN }', /value must be a number/],
    ['{ value: 1, summary: "text" }', /summary must be an array/],
    ['{ value: 1, summary: [{ type: "die", value: "1", faces: 6 }] }', /summary\[0\]\.value/],
    ['{ value: 1, summary: ["x".repeat(201)] }', /at most 200/],
    ['{ value: 1, summary: Array(100).fill("x".repeat(100)) }', /in total/],
    ['{ value: 1, summary: Array(1025).fill("") }', /at most 1024/],
    ['{ value: 1, detail: [{ type: "line" }] }', /detail\[0\]\.content/],
    ['{ value: 1, changes: [{ state: "hp", delta: 1 }] }', /declared/],
    ['{ value: 1, changes: [{ state: "san" }] }', /either delta or set/],
    ['{ value: 1, changes: [{ state: "san", delta: 1, set: 1 }] }', /either delta or set/],
    ['{ value: 1, changes: [{ state: "san", delta: 0.5 }] }', /integer/],
    ['{ value: 1, changes: [{ state: "san", set: 1 }, { state: "san", set: 2 }] }', /at most 1/],
  ] as const) {
    const error = failure(await run(`return ${result};`, { states }));
    assert.ok(error.type === 'InvalidResult', result);
    assert.match(error.message, message);
  }
});

test('changes that make no difference are left out', async () => {
  const states = [
    { name: 'san', value: 60 },
    { name: 'hp', value: 10 },
    { name: 'mp', value: 5 },
  ];
  const { changes } = await done(
    `return { value: 1, changes: [
      { state: 'san', delta: 0 }, { state: 'hp', set: states.hp }, { state: 'mp', delta: -2 },
    ] };`,
    { states },
  );
  assert.deepEqual(changes, [{ state: 'mp', type: 'Adjust', delta: -2 }]);
});

test('runaway scripts stop, and unknown versions are not run', async () => {
  assert.deepEqual(failure(await run('for (;;) {}')), { type: 'OutOfSteps' });
  assert.deepEqual(
    failure(await run("const a = []; for (;;) a.push('x'.repeat(100000) + a.length);")),
    { type: 'OutOfMemory' },
  );
  assert.deepEqual(await run('return { value: 1 };', { apiVersion: 2 }), { type: 'Unsupported' });
});
