import assert from 'node:assert/strict';
import test from 'node:test';
import type { FormulaRollData } from '@boluo/components/roll';
import { evaluate, normalizeVariableLookupKey, parse, parseRollFormula } from '@boluo/interpreter';
import { makeScriptRng } from '@boluo/interpreter/script-runtime';
import { intl } from '../test-helpers/intl';
import { makeRequest, runSource } from '../test-helpers/script-engine';
import { blankScript, convertToScript } from './convert-to-script';

const formulaData = (source: string, params: string[] = []): FormulaRollData => {
  const formula = parseRollFormula(source);
  assert.ok(formula, source);
  return { kind: 'formula', params: params.map((name) => ({ name })), formula };
};
const convert = (...args: Parameters<typeof formulaData>) =>
  convertToScript(intl, formulaData(...args));

test('a converted script gives the result of the formula for the same dice', async () => {
  const values = { 数量: 7, 难度: 6, 力量: 4, 零: 0 };
  const variables = Object.fromEntries(
    Object.entries(values).map(([name, value]) => [normalizeVariableLookupKey(name), value]),
  );
  for (const source of [
    '3d6+2',
    'd20+力量',
    '4d6k3 - (数量 - 2d4l1)',
    '(数量+1d6)×2÷3',
    '数量÷零',
    '(数量)d10e10s>=(难度)',
    '(数量+力量)d6s>=5 b=1 f=2',
    '(数量)d10s<=(难度) s=1 f=10',
    '100d10e2s>=6',
  ]) {
    const converted = convert(source, ['数量', '难度']);
    assert.ok(converted, source);
    const [entity] = parse(`.r ${source}`, { defaultDiceFace: 20, variables }).entities;
    assert.ok(entity?.type === 'Expr', source);
    for (const seed of [
      [1, 2, 3, 4],
      [60726, 50462, 31884, 22174],
      [9, 8, 7, 6],
    ]) {
      const request = makeRequest(converted.data, ['7', '6'], values, seed);
      const outcome = await runSource(converted.source, request);
      assert.ok(outcome.type === 'Done', `${source}: ${JSON.stringify(outcome)}`);
      assert.equal(outcome.value, evaluate(entity.node, makeScriptRng(seed)).value, source);
    }
  }
});

test('states of the formula become states of the script', () => {
  assert.deepEqual(convert('(等级)d10s<=(聆听)', ['等级'])?.data, {
    kind: 'script',
    apiVersion: 1,
    params: [{ name: '等级', type: 'number' }],
    states: ['聆听'],
  });
});

test('fudge dice stay between -4 and 4', async () => {
  const converted = convert('fate+10');
  assert.ok(converted);
  const seen = new Set<number>();
  for (let i = 0; i < 100; i += 1) {
    const outcome = await runSource(
      converted.source,
      makeRequest(converted.data, [], {}, [i, 0, 0, 0]),
    );
    assert.ok(outcome.type === 'Done');
    seen.add(outcome.value);
  }
  assert.ok(Math.min(...seen) >= 6 && Math.max(...seen) <= 14 && seen.size >= 6);
});

test('formulas without a readable script are refused', () => {
  for (const source of ['3#d6', 'coc 50', 'w 5', '(5d10e10s>=8)+1']) {
    assert.equal(convert(source), null, source);
  }
});

test('the script to start from already rolls', async () => {
  const { source } = blankScript(intl);
  const request = makeRequest(
    { kind: 'script', apiVersion: 1, params: [], states: [] },
    [],
    {},
    [1, 2, 3, 4],
  );
  const outcome = await runSource(source, request);
  assert.ok(outcome.type === 'Done' && outcome.value >= 1 && outcome.value <= 20);
});
