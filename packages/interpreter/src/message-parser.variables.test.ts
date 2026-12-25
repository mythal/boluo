import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate, makeRng } from './evaluate';
import {
  formatVariableReference,
  parseMessageContent,
  type MessageParseEnv,
} from './message-parser';
import { normalizeVariableLookupKey } from './variables';

const env: MessageParseEnv = {
  defaultDiceFace: 20,
  variables: {
    [normalizeVariableLookupKey('hp')]: 12,
    [normalizeVariableLookupKey('力量')]: 3,
    [normalizeVariableLookupKey('侦查')]: 60,
    [normalizeVariableLookupKey('hp:满')]: 20,
    [normalizeVariableLookupKey('d20')]: -2,
  },
};
const parseContent = (source: string, mode: 'message' | 'roll' | 'check', environment = env) => {
  const result = parseMessageContent({ text: '', rest: source }, mode, environment);
  assert.ok(result);
  const [entities, state] = result;
  assert.equal(state.text, source);
  assert.equal(state.rest, '');
  return entities;
};
const expr = (source: string, environment = env) => {
  const entity = parseContent(source, 'roll', environment).find((entity) => entity.type === 'Expr');
  assert.ok(entity);
  return entity.node;
};

test('a variable roll captures its value and keeps the same dice stream as a literal', () => {
  const key = normalizeVariableLookupKey('力量');
  const variables = { [key]: 3 };
  const node = expr('d20+力量', { ...env, variables });
  variables[key] = 100;
  const result = evaluate(node, makeRng([1, 2, 3, 4]));
  assert.equal(result.value, evaluate(expr('d20+3'), makeRng([1, 2, 3, 4])).value);
  assert.ok(result.type === 'Binary');
  assert.deepEqual(result.r, { type: 'Variable', name: '力量', value: 3 });
});

test('inline references preserve source spans and support case and quoted identifiers', () => {
  const source = '生命 {HP}，满值 {$[hp:满]}';
  const entities = parseContent(source, 'message');
  assert.deepEqual(
    entities
      .filter((entity) => entity.type === 'Expr')
      .map((entity) => source.slice(entity.start, entity.start + entity.len)),
    ['{HP}', '{$[hp:满]}'],
  );
  assert.deepEqual(expr('$[d20]'), { type: 'Variable', name: 'd20', value: -2 });
});

test('unresolved variables fall back to text while preserving parsed rolls', () => {
  const environments: MessageParseEnv['variables'][] = [
    {},
    { [normalizeVariableLookupKey('missing')]: Number.NaN },
    { [normalizeVariableLookupKey('missing')]: Infinity },
  ];
  for (const variables of environments) {
    assert.deepEqual(parseContent('d20+missing', 'roll', { ...env, variables }), [
      { type: 'Expr', start: 0, len: 3, node: { type: 'Roll', counter: 1, face: 20 } },
      { type: 'Text', start: 3, len: 8 },
    ]);
  }
  for (const source of ['missing', '$[missing]', '$[toString]']) {
    assert.ok(
      parseContent(source, 'roll').every((entity) => entity.type === 'Text'),
      source,
    );
  }
  assert.deepEqual(expr('coc missing'), { type: 'CocRoll', subType: 'NORMAL' });
  const entities = parseContent('生命 {missing}，投骰 {d20}', 'message');
  const expressions = entities.filter((entity) => entity.type === 'Expr');
  assert.deepEqual(
    expressions.map((entity) => entity.node),
    [{ type: 'Roll', counter: 1, face: 20 }],
  );
});

test('CoC targets accept variable snapshots including zero', () => {
  for (const value of [60, 0]) {
    const node = expr('coc 侦查', {
      ...env,
      variables: { [normalizeVariableLookupKey('侦查')]: value },
    });
    assert.ok(node.type === 'CocRoll');
    assert.deepEqual(node.target, { type: 'Variable', name: '侦查', value });
    const result = evaluate(node, makeRng([1, 2, 3, 4]));
    assert.ok(result.type === 'CocRoll');
    assert.equal(result.targetValue, value);
  }
});

test('arithmetic after a CoC target belongs to the target, as in a check', () => {
  const target = (source: string) => {
    const node = expr(source);
    assert.ok(node.type === 'CocRoll', source);
    return node.target;
  };
  for (const text of ['侦查+20', '侦查 - 20', '侦查/2', '(侦查+20)*2', '60+20']) {
    const [check] = parseContent(text, 'check');
    assert.ok(check?.type === 'Expr' && check.node.type === 'CocRoll' && check.node.target);
    for (const name of ['coc', 'cocb', 'cocbb', 'cocp', 'cocpp']) {
      assert.deepEqual(target(`${name} ${text}`), check.node.target, `${name} ${text}`);
    }
  }
});

test('dice after a CoC target are added to the roll, however they are written', () => {
  const dice = ['1d6', 'd6', '2*1d6', '2*(1d6)', '2#d6', '5d10s>=8', 'w 8', 'sr 5', 'dF', 'coc 50'];
  for (const text of dice) {
    const node = expr(`coc 侦查+20+${text}`);
    assert.deepEqual(
      node,
      { type: 'Binary', op: '+', l: expr('coc 侦查+20'), r: expr(text) },
      text,
    );
    const [check] = parseContent(`侦查+20+${text}`, 'check');
    assert.ok(check?.type === 'Expr');
    assert.deepEqual(check.node, node, text);
  }
  for (const source of ['(coc 侦查)+20', 'coc+20'])
    assert.equal(expr(source).type, 'Binary', source);
});

test('a CoC roll after other dice takes what follows as its target', () => {
  assert.deepEqual(expr('1d6+coc 侦查+20'), {
    type: 'Binary',
    op: '+',
    l: expr('1d6'),
    r: expr('coc 侦查+20'),
  });
});

test('text right after a CoC target does not change it', () => {
  for (const [text, reason] of [
    ['60D级文件', 'D级文件'],
    ['60+8d10a8', '+8d10a8'],
  ] as const) {
    const [check, rest] = parseContent(text, 'check');
    assert.ok(check?.type === 'Expr' && rest?.type === 'Text', text);
    assert.deepEqual(check.node, expr('coc 60'));
    assert.equal(text.slice(rest.start, rest.start + reason.length), reason);
  }
});

test('check targets support arithmetic and preserve unparsed reasons', () => {
  const source = '侦查+10 searching';
  const entities = parseContent(source, 'check');
  const [check, reason] = entities;
  assert.equal(entities.length, 2);
  assert.ok(check?.type === 'Expr');
  const result = evaluate(check.node, makeRng([1, 2, 3, 4]));
  assert.ok(result.type === 'CocRoll');
  assert.equal(result.targetValue, 70);
  assert.ok(reason?.type === 'Text');
  assert.equal(source.slice(reason.start, reason.start + reason.len), ' searching');
  assert.deepEqual(parseContent('0', 'check'), [
    {
      type: 'Expr',
      start: 0,
      len: 1,
      node: { type: 'CocRoll', subType: 'NORMAL', target: { type: 'Num', value: 0 } },
    },
  ]);
  for (const suffix of ['+missing', '+', '+*2']) {
    const source = `侦查${suffix}`;
    const [entity, remainder] = parseContent(source, 'check');
    assert.ok(entity?.type === 'Expr');
    assert.deepEqual(entity.node, expr('coc 侦查'));
    assert.ok(remainder?.type === 'Text');
    assert.equal(source.slice(remainder.start, remainder.start + remainder.len), suffix);
  }
  for (const source of ['', 'missing', '$[missing]']) {
    assert.ok(
      parseContent(source, 'check').every((entity) => entity.type === 'Text'),
      source,
    );
  }
});

test('formatted variable references resolve to the named variable', () => {
  assert.equal(formatVariableReference('hp'), 'hp');
  assert.equal(formatVariableReference('力量'), '力量');
  assert.equal(formatVariableReference('maxhp'), 'maxhp');
  for (const name of ['d20', 'coc', 'hp-cur', '2nd', 'hp.max', '❤']) {
    assert.equal(formatVariableReference(name), `$[${name}]`);
  }
  for (const name of ['hp', '力量', 'd20', 'maxhp', 'coc', '2nd', 'hp.max']) {
    const variables = { [normalizeVariableLookupKey(name)]: 7 };
    const node = expr(`d20+${formatVariableReference(name)}`, { ...env, variables });
    assert.ok(node.type === 'Binary');
    assert.deepEqual(node.r, { type: 'Variable', name, value: 7 });
  }
});
