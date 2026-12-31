import { noScripts } from '../test-helpers/scripts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate, makeRng, parse } from '@boluo/interpreter';
import type { ComponentPayload, Entity } from '@boluo/api';
import {
  formatCounterValue,
  readCounterPayload,
  readCounterPreviewPayload,
} from '@boluo/components/counter';
import { prepareCounterMessage } from './prepare-message';
import { prepareStateCommand } from './prepare-state-command';
import type { ScopeEntry } from '../entries/scope-entries';

const counter = (key: string, value: number, max?: number, version = 'v1'): ScopeEntry => ({
  id: `${key}-id`,
  scopeId: 'scope',
  key,
  aliases: [`${key}别名`],
  displayName: '',
  referenceDocumentId: null,
  tags: [],
  posP: 1,
  posQ: 1,
  pos: 1,
  metadataVersion: 'metadata',
  created: '',
  modified: '',
  components: {
    'core/counter': {
      payloadType: 'JSON',
      schemaVersion: 1,
      version,
      modified: '',
      data: max === undefined ? { value } : { value, max },
    },
  },
});

const preview = (source: string, entries: ScopeEntry[]) => {
  const prepared = prepareStateCommand(parse(source), {
    entries,
    scopeId: 'scope',
    mode: 'preview',
  });
  if (prepared.type !== 'Ready') return prepared.type === 'Error' ? prepared.error : null;
  return prepared.plans.map(({ change, operation }) => {
    const { value, max } = readCounterPreviewPayload(change.after)!;
    assert.equal(operation === null, value === null, 'only decided values can be written');
    return `${change.component.key}: ${formatCounterValue(value)}${max == null ? '' : `/${max}`}`;
  });
};

const prepareMessage = async (source: string, entries: ScopeEntry[]) => {
  const prepared = await prepareCounterMessage({
    source,
    editing: false,
    spaceId: 'space',
    character: { scopeId: 'scope' },
    defaultDiceFace: 20,
    loadCanEdit: () => Promise.resolve(true),
    scripts: noScripts,
    loadEntries: () => Promise.resolve(entries),
    spacePresets: { type: 'Loading' } as const,
    loadSpacePresets: () => assert.fail('must not load presets'),
  });
  assert.ok(prepared.type === 'Ready' && prepared.batch);
  const { batch, parsed } = prepared;
  return {
    entities: parsed.entities,
    resolve: async (seed: number[], latest?: ScopeEntry[]) =>
      (await batch.resolve(seed, latest))?.map((operation) => {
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
    ['.st hp10+3', { type: 'UnknownCounter', counterName: 'hp10' }],
    ['.st hp10=3', ['hp10: 3']],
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
    const applied = await resolve(seed);
    assert.deepEqual(applied, [60 - lost + db, str, siz, Math.floor((str + siz) / 10), fate]);
    results.add(JSON.stringify(applied));
  }
  assert.ok(results.size > 30);
});

test('dice are not combined with fractional values, which could fail after sending', () => {
  const entries = [counter('mp', 1.5)];
  const error = { type: 'InvalidNumber', counterName: 'mp' };
  for (const source of ['.st x=mp*1d6', '.st mp-1d6', '.st a=1d6 b=a*mp']) {
    assert.deepEqual(preview(source, entries), error, source);
  }
  assert.deepEqual(preview('.st x=mp*2', entries), ['x: 3']);
});

test('a fractional state can be replaced by a dice roll and then used', () => {
  const entries = [counter('mp', 1.5)];
  assert.deepEqual(preview('.st mp=1d6', entries), ['mp: ??']);
  assert.deepEqual(preview('.st mp=1d6 mp+1 b=mp', entries), ['mp: ??', 'b: ??']);
});

test('a retry builds on other changes and keeps the values the message shows', async () => {
  const seed = [1, 2, 3, 4];
  const entries = [counter('hp', 10), counter('db', 2), counter('敏捷', 60)];

  const adjusted = await prepareMessage('.st hp-1d6+db', entries);
  const first = (await adjusted.resolve(seed))![0]!;
  const latest = [counter('hp', 7, undefined, 'v2'), counter('db', 5, undefined, 'v2')];
  assert.deepEqual(await adjusted.resolve(seed, latest), [first - 3]);

  const withoutOperand = [counter('hp', 7, undefined, 'v2')];
  assert.deepEqual(await adjusted.resolve(seed, withoutOperand), [first - 3]);

  const derived = await prepareMessage('.st 闪避=敏捷/2', entries);
  assert.deepEqual(await derived.resolve(seed, [counter('敏捷', 80, undefined, 'v2')]), [40]);

  const added = await prepareMessage('.st 中毒+2', entries);
  const createdBySomeoneElse = counter('中毒', 3);
  assert.deepEqual(await added.resolve(seed, [...entries, createdBySomeoneElse]), [5]);
});

test('a retry never overwrites, deletes, or recreates what someone else changed', async () => {
  const seed = [1, 2, 3, 4];
  const entries = [counter('hp', 10, 12), counter('mp', 5)];
  const changed = [counter('hp', 3, 12, 'v2'), counter('mp', 5)];
  for (const source of ['.st hp:12', '.st del hp', '.st hp=hp-1d6', '.st mp-1 hp:12']) {
    assert.equal(
      await (await prepareMessage(source, entries)).resolve(seed, changed),
      null,
      source,
    );
  }
  for (const source of ['.st hp+3', '.st hp-3', '.st hp:12']) {
    const { resolve } = await prepareMessage(source, entries);
    for (const [change, latest] of [
      ['entry deleted', []],
      ['value removed by .st del', [{ ...counter('hp', 10, 12), components: {} }]],
      ['deleted and created again', [{ ...counter('hp', 10, 12), id: 'another-id' }]],
    ] as const) {
      assert.equal(
        await resolve(seed, [...latest, counter('mp', 5)]),
        null,
        `${source}: ${change}`,
      );
    }
  }
  const { resolve } = await prepareMessage('.st 新状态:3', entries);
  assert.equal(await resolve(seed, [...entries, counter('新状态', 8)]), null);

  const withoutValue = { ...counter('空', 0), components: {} };
  const restored = await prepareMessage('.st 空:3', [withoutValue]);
  assert.deepEqual(await restored.resolve(seed, [withoutValue]), [3]);
  assert.equal(await restored.resolve(seed, [{ ...withoutValue, id: 'another-id' }]), null);

  const unrelated = await prepareMessage('.st hp:12', entries);
  assert.deepEqual(await unrelated.resolve(seed, [counter('hp', 10, 12)]), [12]);
});
