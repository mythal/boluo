import assert from 'node:assert/strict';
import test from 'node:test';
import { buildVariables, findByVariableName, lookupVariable } from './variables';

test('finding an entry and looking up its variable agree when names collide', () => {
  const half = { key: '射击:手枪', aliases: [], value: 50 };
  const empty = { key: '射击:手枪', aliases: [], value: undefined };
  const full = { key: '手枪', aliases: ['射击：手枪'], value: 60 };
  for (const entries of [
    [half, full],
    [full, half],
    [empty, full],
  ]) {
    const variables = buildVariables(entries, (entry) => entry.value);
    for (const name of ['射击:手枪', '射击：手枪']) {
      assert.equal(findByVariableName(entries, name), entries[0]);
      assert.equal(lookupVariable(variables, name), entries[0]!.value);
    }
  }
});
