import assert from 'node:assert/strict';
import test from 'node:test';
import { hasCommandSyntax } from './commandSyntax';

test('commands are recognized while they are typed', () => {
  for (const source of [
    '.r',
    '.ra 侦查',
    '.r 3d6+2',
    '.st hp-1',
    '。RA 侦查',
    '  .h @xunian psst',
    '.as @xunian; hello',
  ]) {
    assert.equal(hasCommandSyntax(source), true, source);
  }
});

test('expressions are recognized anywhere in the text', () => {
  for (const source of ['I hit for {d}', '伤害【1d6】', '伤害｛1d6｝']) {
    assert.equal(hasCommandSyntax(source), true, source);
  }
});

test('prose is not a command', () => {
  for (const source of ['', 'Hello there.', '...and then', 'Wait. what?', '.5 miles away']) {
    assert.equal(hasCommandSyntax(source), false, source);
  }
});
