import assert from 'node:assert/strict';
import test from 'node:test';
import type { Entity, ExprNode } from '@boluo/api';
import type { ScriptOutcome } from '@boluo/interpreter/script';
import { intl } from '../../test-helpers/intl';
import { type LoadedResults, shownText } from './shown-text';

const show = (text: string, entity: Entity, loaded?: LoadedResults): string =>
  shownText(intl, { text, entities: [entity], seed: [1, 2, 3, 4], hasEntryEffects: true }, loaded);

const script: ExprNode = {
  type: 'ScriptRoll',
  name: '欲望骰',
  apiVersion: 1,
  scriptAssetId: 'asset',
  args: [],
  states: [],
};
const total: ExprNode = { type: 'Binary', op: '+', l: script, r: { type: 'Num', value: 2 } };
const outcome: ScriptOutcome = { type: 'Done', value: 5, summary: [], detail: [], changes: [] };

test('the loaded value of a script counts in the total', () => {
  const source = '{欲望骰+2}';
  const entity: Entity = { type: 'Expr', start: 0, len: source.length, node: total };
  assert.equal(show(source, entity), source);
  assert.equal(
    show(source, entity, { readScript: () => outcome, changes: null }),
    '欲望骰 ⇒ 5+2=7',
  );
});

test('loaded changes replace the command', () => {
  const source = '.st hp-2';
  const component = { entryId: 'hp', scopeId: 's', key: 'hp', componentType: 'core/counter' };
  const entity: Entity = {
    type: 'ComponentReport',
    start: 0,
    len: source.length,
    report: { type: 'Change', items: [component] },
  };
  assert.equal(show(source, entity), source);
  assert.equal(
    show(source, entity, { readScript: () => outcome, changes: 'hp 12 → 10' }),
    'hp 12 → 10',
  );
});
