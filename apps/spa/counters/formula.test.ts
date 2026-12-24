import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate, makeRng, parse } from '@boluo/interpreter';
import type { ComponentPayload, Entity } from '@boluo/api';
import { readCounterPayload } from '@boluo/components/counter';
import { prepareCounterMessage } from './prepare-message';
import { prepareStateCommand } from './prepare-state-command';
import type { EntryMaybeCounter } from './types';

const counter = (key: string, value: number, max?: number): EntryMaybeCounter => ({
  id: `${key}-id`,
  scopeId: 'scope',
  key,
  aliases: [`${key}别名`],
  displayName: '',
  referenceNoteId: null,
  tags: [],
  posP: 1,
  posQ: 1,
  pos: 1,
  metadataVersion: 'metadata',
  created: '',
  modified: '',
  counter: {
    payloadType: 'JSON',
    schemaVersion: 1,
    version: `${key}-version`,
    modified: '',
    data: max === undefined ? { value } : { value, max },
  },
});

const preview = (source: string, entries: EntryMaybeCounter[]) => {
  const prepared = prepareStateCommand(parse(source), {
    entries,
    scopeId: 'scope',
    mode: 'preview',
  });
  if (prepared.type !== 'Ready') return prepared.type === 'Error' ? prepared.error : null;
  return prepared.plans.map(({ change }) => {
    const { value, max } = readCounterPayload(change.after)!;
    return `${change.component.key}: ${change.undecided ? '??' : value}${max == null ? '' : `/${max}`}`;
  });
};

const prepareMessage = async (source: string, entries: EntryMaybeCounter[]) => {
  const prepared = await prepareCounterMessage({
    source,
    editing: false,
    spaceId: 'space',
    character: { scopeId: 'scope' },
    defaultDiceFace: 20,
    loadEntries: () => Promise.resolve(entries),
  });
  assert.ok(prepared.type === 'Ready' && prepared.batch);
  const { batch, parsed } = prepared;
  return {
    entities: parsed.entities,
    resolve: (seed: number[], latest?: EntryMaybeCounter[]) =>
      batch.resolve(seed, latest)?.map((operation) => {
        const payload =
          operation.type === 'Create'
            ? operation.components?.['core/counter']
            : operation.type === 'Update' && operation.changes[0]?.action === 'SET'
              ? operation.changes[0]
              : null;
        return readCounterPayload(payload as ComponentPayload | null)?.value;
      }) ?? null,
  };
};

const describe = (source: string, entities: readonly Entity[]) =>
  entities.map((entity) =>
    entity.type === 'ComponentReport'
      ? entity.report.type
      : `${entity.type}:${source.slice(entity.start, entity.start + entity.len)}`,
  );

const seeds = Array.from({ length: 40 }, (_, index) => [index * 5, 7, index, 200 - index]);

test('formulas use current values, aliases, and values set earlier in the command', () => {
  const entries = [counter('敏捷', 65), counter('hp', 10, 12)];
  for (const [source, expected] of [
    ['.st 闪避=敏捷/2', ['闪避: 32']],
    ['.st 闪避=敏捷别名/2', ['闪避: 32']],
    ['.st hp-=敏捷/10+1', ['hp: 3/12']],
    ['.st hp-3-2', ['hp: 5/12']],
    ['.st hp:20/30 a=hp+1', ['hp: 20/30', 'a: 21']],
    ['.st a=5 b=a*2 a+1 c=a', ['a: 6', 'b: 10', 'c: 6']],
    ['.st hp=敏捷/0', ['hp: 0/12']],
    ['.st 中毒+2', ['中毒: 2']],
    ['.st 中毒+1d4', ['中毒: ??']],
    ['.st hp-1d6 敏捷:10', ['hp: ??/12', '敏捷: 10']],
    ['.st hp-1d6 hp:3', ['hp: 3/12']],
    ['.st 体质=3d6*5 体型=(2d6+6)*5 生命=(体质+体型)/10', ['体质: ??', '体型: ??', '生命: ??']],
    ['.st 闪避=敏婕/2', { type: 'UnknownCounter', counterName: '敏婕' }],
    ['.st 血粮-3', { type: 'UnknownCounter', counterName: '血粮' }],
    ['.st 血粮-1d3', { type: 'UnknownCounter', counterName: '血粮' }],
    ['.st a=1d6 b=1d4+a', { type: 'PendingRollReference', counterName: 'a' }],
    ['.st hp=敏捷*9007199254740991', { type: 'InvalidNumber', counterName: 'hp' }],
  ] as const) {
    assert.deepEqual(preview(source, entries), expected, source);
  }
});

test('only commands with dice show their text next to the report', async () => {
  const entries = [counter('san', 60, 70), counter('mp', 6), counter('db', 2)];
  const plain = '.st mp=san/5';
  const plainMessage = await prepareMessage(plain, entries);
  assert.deepEqual(describe(plain, plainMessage.entities), ['Change']);

  const source = '.as @a; .st san-1-1d6+db mp:10\n .st x=2d6 y=x/2';
  const { entities } = await prepareMessage(source, entries);
  assert.deepEqual(describe(source, entities), [
    'Text:san-1-',
    'Expr:1d6',
    'Text:+',
    'Expr:db',
    'Text: mp:10\n',
    'Text:x=',
    'Expr:2d6',
    // Waits for x, so its value cannot be shown in the message.
    'Text: y=x/2',
    'Change',
  ]);
  const variable = entities[3];
  assert.ok(variable?.type === 'Expr');
  assert.deepEqual(variable.node, { type: 'Variable', name: 'db', value: 2 });
});

test('applied values match the dice that the message shows', async () => {
  const entries = [counter('san', 60), counter('db', 2)];
  const { entities, resolve } = await prepareMessage(
    '.st san-1d6+db 力量=4d6kh3*5 体型=(2d6+6)*5 hp=(力量+体型)/10 luck+dF',
    entries,
  );
  const results = new Set<string>();
  for (const seed of seeds) {
    const rng = makeRng(seed);
    const [lost, db, str, siz, fate] = entities.flatMap((entity) =>
      entity.type === 'Expr' ? [evaluate(entity.node, rng).value] : [],
    ) as [number, number, number, number, number];
    const applied = resolve(seed);
    assert.deepEqual(applied, [60 - lost + db, str, siz, Math.floor((str + siz) / 10), fate]);
    results.add(JSON.stringify(applied));
  }
  assert.ok(results.size > 30);
});

test('a retry keeps the values the message shows, but never overwrites another change', async () => {
  const seed = [1, 2, 3, 4];
  const entries = [counter('hp', 10), counter('db', 2), counter('敏捷', 60)];

  const adjusted = await prepareMessage('.st hp-1d6+db', entries);
  const first = adjusted.resolve(seed)![0]!;
  assert.deepEqual(adjusted.resolve(seed, [counter('hp', 7), counter('db', 5)]), [first - 3]);

  const derived = await prepareMessage('.st 闪避=敏捷/2', entries);
  assert.deepEqual(derived.resolve(seed, [counter('敏捷', 80)]), [40]);

  const overwriting = await prepareMessage('.st hp=hp-1d6', entries);
  assert.equal(overwriting.resolve(seed, [counter('hp', 7)]), null);
  assert.deepEqual(overwriting.resolve(seed, entries), overwriting.resolve(seed));
});
