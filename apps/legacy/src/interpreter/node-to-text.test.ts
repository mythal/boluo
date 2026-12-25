import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeVariableLookupKey, parse } from '@boluo/interpreter';
import { evaluate, makeRng } from '@boluo/interpreter/evaluate';
import { nodeToText } from './node-to-text';

test('scripts are not run, but the total is shown as unknown', () => {
  const [entity] = parse('.r (欲望骰 5)+3', {
    defaultDiceFace: 20,
    presets: {
      [normalizeVariableLookupKey('欲望骰')]: {
        name: '欲望骰',
        data: {
          kind: 'script',
          apiVersion: 1,
          scriptAssetId: 'asset',
          params: [{ name: '骰数', type: 'number' }],
          states: [],
        },
      },
    },
  }).entities;
  assert.ok(entity?.type === 'Expr');
  assert.equal(
    nodeToText(evaluate(entity.node, makeRng([1, 2, 3, 4]))),
    '(欲望骰(骰数 5): 请在新版中查看结果)=??+3=??',
  );
});

test('limited dice pools say so in exported text', () => {
  const [entity] = parse('.r 100d10e2s>=8', { defaultDiceFace: 20 }).entities;
  assert.ok(entity?.type === 'Expr');
  const text = nodeToText(evaluate(entity.node, makeRng([1, 2, 3, 4])));
  assert.match(text, /起始骰子最多 64 颗/);
  assert.match(text, /达到 256 颗上限，停止加骰/);
});
