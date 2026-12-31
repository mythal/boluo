import assert from 'node:assert/strict';
import test from 'node:test';
import type { EntryMetadata } from '@boluo/api';
import { rollPayload } from '@boluo/components/roll';
import { parseRollFormula } from '@boluo/interpreter';
import { prepareCounterMessage } from '../counters/prepare-message';
import { resolveCommandIssue } from '../counters/prepare-preview';
import { counterSnapshot } from '../counters/operations';
import type { ComposeCountersState, CommandIssue } from '../counters/types';
import type { ScopeEntry } from '../entries/scope-entries';
import { hasBlockingComposeIssue } from '../state/compose-issues';
import { noScripts } from '../test-helpers/scripts';
import { intl } from '../test-helpers/intl';
import { presetIssueMessage } from './feedback';
import { buildPresets, insertablePresets, needsArguments, readCallablePresets } from './lookup';
import type { SpacePresetsState } from './types';

const metadata = (key: string, aliases: string[] = []): EntryMetadata => ({
  id: key,
  scopeId: 'scope',
  key,
  aliases,
  displayName: '',
  referenceDocumentId: null,
  tags: [],
  posP: 1,
  posQ: 1,
  pos: 1,
  metadataVersion: 'metadata',
  created: '',
  modified: '',
});
const version = { version: 'v1', modified: '' };
const preset = (key: string, params: string[], source: string, aliases?: string[]): ScopeEntry => {
  const formula = parseRollFormula(source);
  assert.ok(formula);
  const data = { kind: 'formula', params: params.map((name) => ({ name })), formula } as const;
  const component = { ...version, ...rollPayload(data) };
  return { ...metadata(key, aliases), components: { 'core/roll': component } };
};
const state = (key: string, value: number): ScopeEntry => ({
  ...metadata(key),
  components: {
    'core/counter': { ...version, payloadType: 'JSON', schemaVersion: 1, data: { value } },
  },
});

const resonance = preset('共鸣判定', ['等级', '判定值'], '(等级)d10s<=(判定值) s=1 f=10', ['gm']);

const prepare = (
  source: string,
  {
    entries,
    spacePresets = [resonance],
    lastPresets = { type: 'Loading' },
    ...overrides
  }: {
    entries?: ScopeEntry[];
    spacePresets?: ScopeEntry[];
    lastPresets?: SpacePresetsState;
    staleEntries?: ScopeEntry[];
    loadEntries?: () => Promise<ScopeEntry[]>;
    loadSpacePresets?: () => Promise<ScopeEntry[]>;
    character?: 'LoadFailed';
  } = {},
) =>
  prepareCounterMessage({
    source,
    editing: false,
    spaceId: 'space',
    character: entries && { scopeId: 'scope' },
    defaultDiceFace: 20,
    loadCanEdit: () => Promise.resolve(true),
    scripts: noScripts,
    loadEntries: () => Promise.resolve(entries ?? []),
    spacePresets: lastPresets,
    loadSpacePresets: () => Promise.resolve(spacePresets),
    ...overrides,
  });
const issue = async (...args: Parameters<typeof prepare>) => {
  const prepared = await prepare(...args);
  assert.ok(prepared.type === 'Error', args[0]);
  return prepared.error;
};
const roll = async (...args: Parameters<typeof prepare>) => {
  const prepared = await prepare(...args);
  assert.ok(prepared.type === 'Ready', args[0]);
  const entity = prepared.parsed.entities.find((entity) => entity.type === 'Expr');
  return entity?.node;
};
const mustNotLoad = () => assert.fail('must not load Space presets');

test('a Space preset can be called without a Character, by name or alias', async () => {
  const expected = await roll('.r 3d10s<=7 s=1 f=10');
  for (const source of ['.r 共鸣判定 3 7', '.r gm 3 7']) {
    assert.deepEqual(await roll(source), { ...expected, name: '共鸣判定' });
  }
  const wrapped = await roll('.r (共鸣判定 3 7) - 1');
  assert.ok(wrapped?.type === 'Binary' && wrapped.l.type === 'SubExpr');
  assert.deepEqual(wrapped.l.node, { ...expected, name: '共鸣判定' });
  assert.deepEqual(await issue('.r (共鸣判定 3) - 1'), {
    type: 'MissingArgument',
    preset: '共鸣判定',
    parameter: '判定值',
  });
  assert.deepEqual(await issue('.r 共鸣判定 聆听 7'), {
    type: 'PresetNeedsCharacter',
    preset: '共鸣判定',
    state: '聆听',
  });
});

test('a Space preset is found behind a call of a preset of the Character', async () => {
  const entries = [state('力量', 3), preset('加值', ['x'], 'x+力量')];
  for (const source of ['.r (加值 1)+共鸣判定 3 7', '.r 2#(加值 1)+共鸣判定 3 7']) {
    const node = await roll(source, { entries });
    const sum = node?.type === 'Repeat' ? node.node : node;
    assert.ok(sum?.type === 'Binary', source);
    assert.equal(sum.r.type, 'CountRoll', source);
  }
});

test("a Character's own names come before Space presets", async () => {
  const own = await roll('.r 共鸣判定 5', {
    entries: [preset('共鸣判定', ['x'], '(x)d10e10s>=7')],
  });
  assert.ok(own?.type === 'CountRoll');
  assert.equal(own.face, 10);
  assert.equal(own.again, 10);
  assert.deepEqual(await roll('.r 共鸣判定', { entries: [state('共鸣判定', 12)] }), {
    type: 'Variable',
    name: '共鸣判定',
    value: 12,
  });
  const shared = await roll('.r 共鸣判定 聆听 7', { entries: [state('聆听', 2)] });
  assert.ok(shared?.type === 'CountRoll');
  assert.deepEqual(shared.counter, { type: 'Variable', name: '聆听', value: 2 });
});

test('only presets with parameters need arguments', () => {
  const presets = buildPresets([state('力量', 3)], [resonance, preset('三角机构', [], '6d4s=3')]);
  for (const [command, expected] of [
    ['共鸣判定', true],
    ['GM', true],
    ['三角机构', false],
    ['力量', false],
    ['d', false],
    ['共鸣判定 3 7', false],
  ] as const) {
    assert.equal(needsArguments(presets, command), expected, command);
  }
});

test('Space presets are only loaded when a name may call one', async () => {
  const options = { entries: [state('力量', 3)], loadSpacePresets: mustNotLoad };
  for (const source of [
    'hello 共鸣判定',
    '.r 3d10s<=7',
    '.r d20+力量',
    '.r d20 共鸣判定',
    '.ra 力量',
    '{力量}',
    '.st 力量+1',
  ]) {
    assert.equal((await prepare(source, options)).type, 'Ready', source);
  }
  const offline = { loadSpacePresets: () => Promise.reject(new Error('offline')) };
  assert.deepEqual(await issue('.r 共鸣判定 3 7', offline), { type: 'PresetsLoadFailed' });
  assert.equal((await prepare('共鸣判定 3', offline)).type, 'Ready');
});

test('known Space presets are only loaded again while they may be out of date', async () => {
  const current = { type: 'Ready', entries: [resonance], isRefreshing: false } as const;
  const upToDate = { ...current, lastRefreshFailed: false };
  const options = { entries: [], loadSpacePresets: mustNotLoad, lastPresets: upToDate };
  assert.equal((await prepare('.r 共鸣判定 3 7', options)).type, 'Ready');
  for (const lastPresets of [
    { ...upToDate, isRefreshing: true },
    { ...upToDate, lastRefreshFailed: true },
  ]) {
    const changed = preset('共鸣判定', [], '1d6');
    const node = await roll('.r 共鸣判定', { entries: [], lastPresets, spacePresets: [changed] });
    assert.equal(node?.type === 'SubExpr' && node.node.type, 'Roll');
  }
});

test('text that only looks like a call is sent even if names cannot be loaded', async () => {
  const fail = () => Promise.reject(new Error('offline'));
  const known = {
    type: 'Ready',
    entries: [resonance],
    isRefreshing: false,
    lastRefreshFailed: true,
  } as const;
  const noPresets = { loadSpacePresets: fail };
  const noEntries = { entries: [], loadEntries: fail };
  for (const source of ['。哈哈', '.hello', '【系统】你好', '{笔记 1} {1d6}']) {
    for (const options of [
      noPresets,
      { ...noPresets, lastPresets: known },
      { ...noPresets, entries: [state('力量', 3)] },
      noEntries,
      { ...noEntries, staleEntries: [state('力量', 3)] },
    ]) {
      const prepared = await prepare(source, options);
      assert.ok(prepared.type === 'Ready', source);
      assert.equal(prepared.parsed.text, source);
    }
  }
  // Dice and known names are never sent as text silently.
  for (const source of ['.r hello', '{1d20+hello}', '.gm 3 7', '{共鸣判定 3 7}']) {
    const options = { ...noPresets, lastPresets: known };
    assert.deepEqual(await issue(source, options), { type: 'PresetsLoadFailed' }, source);
  }
  for (const source of ['.r hello', '{1d20+力量}', '{力量}', '.st 力量+1']) {
    const options = { ...noEntries, staleEntries: [state('力量', 3)] };
    assert.deepEqual(await issue(source, options), { type: 'LoadFailed' }, source);
  }
});

test('no Space preset is rolled in place of one that an unknown Character may have', async () => {
  const offline = () => Promise.reject(new Error('offline'));
  const known: SpacePresetsState = {
    type: 'Ready',
    entries: [resonance],
    isRefreshing: false,
    lastRefreshFailed: false,
  };
  const failed = { type: 'LoadFailed' };
  const character = 'LoadFailed' as const;
  const options = { character, lastPresets: known, loadSpacePresets: mustNotLoad };
  for (const source of ['.共鸣判定 3 7', '{gm 3 7}', '.r 1d20+hp', '.st hp-1']) {
    assert.deepEqual(await issue(source, options), failed, source);
  }
  assert.deepEqual(await issue('.共鸣判定 3 7', { character }), failed);
  for (const loadSpacePresets of [undefined, offline]) {
    const text = await prepare('.hello', {
      character,
      ...(loadSpacePresets && { loadSpacePresets }),
    });
    assert.equal(text.type, 'Ready');
    assert.equal(text.batch, null);
  }
});

test('.st rejects presets in every position, and lists only show counters', async () => {
  const entries = [state('hp', 10), preset('共鸣判定', ['x'], 'x', ['gm'])];
  for (const [source, counterName] of [
    ['.st 共鸣判定=3', '共鸣判定'],
    ['.st gm 3', 'gm'],
    ['.st hp-1 共鸣判定+1', '共鸣判定'],
    ['.st hp=共鸣判定', '共鸣判定'],
    ['.st del 共鸣判定', '共鸣判定'],
    ['.st show 共鸣判定', '共鸣判定'],
  ] as const) {
    assert.deepEqual(
      await issue(source, { entries }),
      { type: 'PresetEntry', counterName },
      source,
    );
  }
  assert.deepEqual(
    counterSnapshot(entries)
      .unwrap()
      .map(({ component }) => component.key),
    ['hp'],
  );
});

test('.st rejects a preset that also has a counter, but can still remove the counter', async () => {
  const both = { ...preset('检定', [], 'd20').components, ...state('检定', 1).components };
  const entries = [{ ...state('检定', 1), components: both }];
  assert.deepEqual(await issue('.st 检定=3', { entries }), {
    type: 'PresetEntry',
    counterName: '检定',
  });
  assert.equal((await prepare('.st del 检定', { entries })).type, 'Ready');
});

test('the preview reports the same issues as sending, and they block it', async () => {
  const space = {
    type: 'Ready',
    entries: [resonance],
    isRefreshing: false,
    lastRefreshFailed: false,
  } satisfies SpacePresetsState;
  const entries = [state('聆听', 2)];
  const ready: ComposeCountersState = {
    type: 'Ready',
    scopeId: 'scope',
    entries,
    canEdit: true,
    isRefreshing: false,
    lastRefreshFailed: false,
  };
  const none: ComposeCountersState = { type: 'Unavailable' };
  const resolve = (
    source: string,
    counters: ComposeCountersState = none,
    presets: SpacePresetsState = space,
  ) => resolveCommandIssue(source, false, counters, presets);

  for (const source of ['.r 共鸣判定 3', '.r 共鸣判定 1d6 7', '.r 共鸣判定 五感 7']) {
    const found: Array<CommandIssue | null> = [resolve(source), resolve(source, ready)];
    assert.deepEqual(found, [await issue(source), await issue(source, { entries })], source);
    for (const each of found) assert.ok(each && hasBlockingComposeIssue([each]));
  }
  assert.equal(resolve('.r 共鸣判定 3 7'), null);
  assert.equal(resolve('.r 共鸣判定 聆听 7', ready), null);
  assert.equal(resolve('共鸣判定 3'), null);

  const loading = resolve('.r 共鸣判定 3 7', none, { type: 'Loading' });
  assert.deepEqual(loading, { type: 'LoadingPresets' });
  assert.equal(hasBlockingComposeIssue([loading]), false);
  assert.deepEqual(resolve('.r 共鸣判定 3 7', none, { type: 'Error' }), {
    type: 'PresetsLoadFailed',
  });
  assert.deepEqual(resolve('.r 共鸣判定 3', none, { ...space, lastRefreshFailed: true }), {
    type: 'PresetsLoadFailed',
  });
  assert.equal(resolve('.r d20', none, { type: 'Loading' }), null);
});

test('messages name what is missing', () => {
  const base = { preset: '共鸣判定', parameter: '判定值' };
  assert.equal(
    presetIssueMessage(intl, { type: 'MissingArgument', ...base }),
    '“共鸣判定” needs a value for “判定值”.',
  );
  assert.match(
    presetIssueMessage(intl, { type: 'MissingPresetState', state: '聆听', ...base }),
    /聆听/,
  );
});

test('presets of the space that the character replaces are not listed', () => {
  const character = [preset('attack', [], '1d20')];
  const space = [preset('attack', [], '1d6'), preset('dodge', ['bonus'], '1d20+bonus')];
  const listed = readCallablePresets(character, space).suggestions;
  assert.deepEqual(
    listed.map(({ key }) => key),
    ['attack', 'dodge'],
  );
  assert.deepEqual(listed[0], readCallablePresets(character, []).suggestions[0]);
});

test('suggestions leave out names that call something else', () => {
  const character = [preset('attack', [], '1d20', ['hit']), state('luck', 3)];
  const space = [
    preset('hit', [], '1d6'),
    preset('luck', [], '1d6'),
    preset('ritual', ['bonus'], '1d20+bonus', ['hit', 'rite']),
  ];
  assert.deepEqual(
    readCallablePresets(character, space).suggestions.map(({ command, aliases }) => [
      command,
      aliases,
    ]),
    [
      ['.attack', ['hit']],
      ['.luck', []],
      ['.r ritual', ['rite']],
    ],
  );
});

test('an entry that is not a preset does not stand in for one with the same name', () => {
  const note: ScopeEntry = { ...metadata('sword'), displayName: 'My note', components: {} };
  const space = [preset('sword', [], '1d8', ['strike'])];
  assert.deepEqual(
    readCallablePresets([note], space).suggestions.map(({ name, aliases }) => [name, aliases]),
    [['sword', ['strike']]],
  );
});

test('a space preset is still called and listed when a character state cannot appear there', async () => {
  const spot = preset('侦查', [], 'coc 侦查');
  const entries = [state('共鸣判定', 12), state('侦查', 60)];
  const spacePresets = [resonance, spot];

  for (const source of ['.共鸣判定 3 7', '{共鸣判定 3 7}', '{共鸣判定 -1 7}']) {
    const node = await roll(source, { entries, spacePresets });
    assert.ok(node?.type === 'CountRoll', source);
    assert.equal(node.name, '共鸣判定', source);
  }
  const wrapped = await roll('.r (共鸣判定 3 7) - 1', { entries, spacePresets });
  assert.ok(wrapped?.type === 'Binary' && wrapped.l.type === 'SubExpr');
  assert.equal(wrapped.l.node.type, 'CountRoll');

  const check = await roll('.侦查', { entries, spacePresets });
  assert.ok(check?.type === 'SubExpr' && check.node.type === 'CocRoll');
  assert.deepEqual(check.node.target, { type: 'Variable', name: '侦查', value: 60 });

  for (const [source, name, value] of [
    ['{侦查}', '侦查', 60],
    ['.r 侦查', '侦查', 60],
    ['.r 共鸣判定', '共鸣判定', 12],
    ['.r 共鸣判定 3 7', '共鸣判定', 12],
  ] as const) {
    assert.deepEqual(await roll(source, { entries, spacePresets }), {
      type: 'Variable',
      name,
      value,
    });
  }

  for (const source of ['{侦查 很高}', '你的{侦查：60}不错', '{侦查＋1}', '{共鸣判定 很高}']) {
    const prepared = await prepare(source, { entries, spacePresets });
    assert.equal(prepared.type, 'Ready', source);
    assert.ok(
      prepared.parsed.entities.every((entity) => entity.type === 'Text'),
      source,
    );
  }

  const stunt = preset('stunt', ['bonus'], '1d20+bonus');
  const attack = preset('攻击', [], '1d20');
  const suggestions = readCallablePresets(
    [...entries, state('stunt', 1)],
    [...spacePresets, stunt, attack],
  ).suggestions;
  assert.deepEqual(
    suggestions.map(({ key, command, inlineCall }) => [key, command, inlineCall]),
    [
      ['共鸣判定', '.共鸣判定', 'braces-only'],
      ['侦查', '.侦查', 'none'],
      ['攻击', '.攻击', 'any'],
    ],
  );
  for (const source of [
    '',
    '   ',
    '.in ',
    '.in',
    '.me ',
    '.h ',
    '.h @alice; ',
    '.mute ',
    '.as Bob; ',
  ]) {
    assert.deepEqual(
      insertablePresets(suggestions, source).map(({ key }) => key),
      ['共鸣判定', '侦查', '攻击'],
      source,
    );
  }
  for (const source of ['.as ', '.as Bob', '.r ', '.in hello', '查看四周 ']) {
    assert.deepEqual(
      insertablePresets(suggestions, source).map(({ key }) => key),
      ['共鸣判定', '攻击'],
      source,
    );
  }
});
