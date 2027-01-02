import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeVariableLookupKey,
  parseRollFormula,
  type Presets,
  type Variables,
} from '@boluo/interpreter';
import { calledPresetKeys } from './recentPresets';

const attack = { name: '攻击', data: null };
const presets = { 攻击: attack, atk: attack, dodge: { name: 'dodge', data: null } } as Presets;

test('presets are recognised by any of their names, wherever they are called', () => {
  assert.deepEqual(calledPresetKeys('.攻击 3', presets), ['攻击']);
  assert.deepEqual(calledPresetKeys('.h .ATK', presets), ['攻击']);
  assert.deepEqual(calledPresetKeys('I try {dodge} and {atk}', presets), ['dodge', '攻击']);
  assert.deepEqual(calledPresetKeys('.r 1d20 攻击', presets), []);
});

test('reading a state with the same name as a space preset does not record the preset', () => {
  const spotFormula = parseRollFormula('coc 侦查')!;
  const resonanceFormula = parseRollFormula('(等级)d10s<=(判定值)')!;
  const bonusFormula = parseRollFormula('1d20+x')!;
  const sharedPresets: Presets = {
    [normalizeVariableLookupKey('侦查')]: {
      name: '侦查',
      data: { kind: 'formula', params: [], formula: spotFormula },
      yieldsToState: true,
    },
    [normalizeVariableLookupKey('共鸣判定')]: {
      name: '共鸣判定',
      data: {
        kind: 'formula',
        params: [{ name: '等级' }, { name: '判定值' }],
        formula: resonanceFormula,
      },
      yieldsToState: true,
    },
    [normalizeVariableLookupKey('加值')]: {
      name: '加值',
      data: { kind: 'formula', params: [{ name: 'x' }], formula: bonusFormula },
      yieldsToState: true,
    },
  };
  const variables: Variables = {
    [normalizeVariableLookupKey('侦查')]: 60,
    [normalizeVariableLookupKey('共鸣判定')]: 12,
    [normalizeVariableLookupKey('加值')]: 5,
  };

  for (const source of ['.r 侦查', '{侦查}', '{侦查 很高}', '.r 共鸣判定 3 7', '{加值 -1}']) {
    assert.deepEqual(calledPresetKeys(source, sharedPresets, variables), [], source);
  }
  assert.deepEqual(calledPresetKeys('.侦查', sharedPresets, variables), ['侦查']);
  assert.deepEqual(calledPresetKeys('{共鸣判定 3 7}', sharedPresets, variables), ['共鸣判定']);
  assert.deepEqual(calledPresetKeys('{共鸣判定 -1 7}', sharedPresets, variables), ['共鸣判定']);
  assert.deepEqual(calledPresetKeys('.加值 -1', sharedPresets, variables), ['加值']);
});
