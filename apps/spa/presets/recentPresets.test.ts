import assert from 'node:assert/strict';
import test from 'node:test';
import type { Presets } from '@boluo/interpreter';
import { calledPresetKeys } from './recentPresets';

const attack = { name: '攻击', data: null };
const presets = { 攻击: attack, atk: attack, dodge: { name: 'dodge', data: null } } as Presets;

test('presets are recognised by any of their names, wherever they are called', () => {
  assert.deepEqual(calledPresetKeys('.攻击 3', presets), ['攻击']);
  assert.deepEqual(calledPresetKeys('.h .ATK', presets), ['攻击']);
  assert.deepEqual(calledPresetKeys('I try {dodge} and {atk}', presets), ['dodge', '攻击']);
  assert.deepEqual(calledPresetKeys('.r 1d20 攻击', presets), []);
});
