import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from '@boluo/interpreter';
import type { ScopeEntry } from '../entries/scope-entries';
import { replaceFirstStateName, stateKeysByDisplayName, unknownStateName } from './suggest-states';

const state = (key: string, displayName: string, pos: number): ScopeEntry =>
  ({
    id: key,
    key,
    displayName,
    aliases: [],
    pos,
    components: {
      'core/counter': {
        componentType: 'core/counter',
        payloadType: 'JSON',
        schemaVersion: 1,
        data: { value: 12 },
      },
    },
  }) as unknown as ScopeEntry;

test('suggests every state shown under the name', () => {
  const entries = [state('SAN', '理智', 2), state('MP', '生命值', 1), state('HP', '生命值', 0)];
  assert.deepEqual(stateKeysByDisplayName('生命值', entries), ['HP', 'MP']);
  assert.deepEqual(stateKeysByDisplayName('生命', entries), []);
  assert.deepEqual(stateKeysByDisplayName('理智', [{ ...entries[0]!, components: {} }]), []);
});

test('only a name typed in the draft can be replaced', () => {
  const issue = { type: 'MissingPresetState', preset: '判定', state: '生命值' } as const;
  assert.equal(unknownStateName({ ...issue, parameter: '目标' }), '生命值');
  assert.equal(unknownStateName({ ...issue, parameter: null }), null);
  assert.equal(unknownStateName({ type: 'UnknownCounter', counterName: '生命值' }), '生命值');
});

test('replaces the name and leaves the rest of the draft alone', () => {
  const replace = (source: string, key = 'HP') => replaceFirstStateName(source, '生命值', key);
  assert.equal(replace('.st 生命值-2'), '.st HP-2');
  assert.equal(replace('.st生命值-2'), '.stHP-2');
  assert.equal(replace('.st 生命值上限-1 生命值-2'), '.st 生命值上限-1 HP-2');
  assert.equal(replace('.st san-1 $[生命值]-2'), '.st san-1 HP-2');
  assert.equal(replace('.r 判定 3+生命值 因为生命值低'), '.r 判定 3+HP 因为生命值低');
  assert.equal(replace('.st 生命值12'), '.st HP12');
  assert.equal(replace('.st $[生命值2]-1 生命值12'), '.st $[生命值2]-1 HP12');
  assert.equal(replace('.st 最大生命值-2'), null);
  assert.equal(replace('.as 生命值; .st 生命值-2'), '.as 生命值; .st HP-2');
  assert.equal(replaceFirstStateName('.st $[SAN-上限]-2', 'SAN-上限', 'SAN'), '.st SAN-2');
});

test('a replaced name is read as the key it was replaced with', () => {
  for (const key of ['HP', 'hp-cur', 'd20', '力量3d6', '射击:手枪']) {
    for (const source of ['.st 生命值-2', '.st生命值-2', ".st '生命值'-2", '.st 生命值12']) {
      const replaced = replaceFirstStateName(source, '生命值', key);
      assert.ok(replaced);
      const command = parse(replaced).stateCommand?.command;
      assert.ok(command?.type === 'Update', replaced);
      assert.deepEqual(
        command.assignments.map(({ name }) => name),
        [key],
      );
    }
  }
});
