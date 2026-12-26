import assert from 'node:assert/strict';
import test from 'node:test';
import type { Value } from '@boluo/types/bindings';
import { type FormulaRollData, readRollPayload, rollPayload, type ScriptRollData } from './roll';

const data: FormulaRollData = {
  kind: 'formula',
  params: [{ name: '等级' }],
  formula: {
    type: 'CountRoll',
    counter: { type: 'Variable', name: '等级' },
    face: 10,
    again: 0,
    rules: [{ op: '<=', value: { type: 'Num', value: 7 }, score: 1 }],
  },
};
const script: ScriptRollData = {
  kind: 'script',
  apiVersion: 1,
  scriptAssetId: 'asset',
  params: [
    { name: '成功', type: 'number' },
    { name: '失败', type: 'dice' },
  ],
  states: ['san'],
};
const read = (value: Value) =>
  readRollPayload({ payloadType: 'JSON', schemaVersion: 1, data: value });

test('a stored preset reads back unchanged', () => {
  assert.deepEqual(readRollPayload(rollPayload(data)), data);
  assert.deepEqual(readRollPayload(rollPayload(script)), script);
});

test('unknown kinds and damaged data are not read', () => {
  const json = rollPayload(data);
  assert.ok(json.payloadType === 'JSON');
  const stored = json.data as { formula: { rules: Value[] } };
  for (const value of [
    null,
    {},
    { ...stored, kind: 'script' },
    { ...script, apiVersion: 2 },
    { ...script, scriptAssetId: undefined },
    { ...script, params: [{ name: '成功' }] },
    { ...script, params: [{ name: '成功', type: 'text' }] },
    { ...script, states: undefined },
    { ...stored, params: ['等级'] },
    { ...stored, formula: { type: 'Unknown' } },
    { ...stored, formula: { ...stored.formula, again: 1 } },
    { ...stored, formula: { ...stored.formula, face: 0 } },
    { ...stored, formula: { ...stored.formula, counter: { type: 'FateRoll' } } },
    { ...stored, formula: { ...stored.formula, rules: [{ op: '~', value: 1, score: 1 }] } },
  ] as unknown as Value[]) {
    assert.equal(read(value), null, JSON.stringify(value));
  }
  assert.equal(readRollPayload({ ...json, schemaVersion: 2 }), null);
  assert.equal(readRollPayload({ payloadType: 'ASSET', assetId: 'asset' }), null);
});
