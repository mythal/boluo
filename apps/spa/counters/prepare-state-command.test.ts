import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from '@boluo/interpreter';
import { prepareCounterPreview, resolveCommandIssue as resolveIssue } from './prepare-preview';
import { prepareStateCommand } from './prepare-state-command';
import type { ScopeEntry } from '../entries/scope-entries';
import type { ComposeCountersState } from './types';

const counterEntry = (key: string, displayName: string): ScopeEntry =>
  ({
    id: key,
    key,
    displayName,
    aliases: [],
    pos: 0,
    components: {
      'core/counter': {
        componentType: 'core/counter',
        payloadType: 'JSON',
        schemaVersion: 1,
        data: { value: 12 },
      },
    },
  }) as unknown as ScopeEntry;

const prepare = (
  source: string,
  loadState: ComposeCountersState = {
    type: 'Ready',
    scopeId: 'scope',
    entries: [],
    canEdit: true,
    isRefreshing: false,
    lastRefreshFailed: false,
  },
  editing = false,
) => prepareCounterPreview(parse(source), { source, loadState, editing });

const resolveCommandIssue = (source: string, editing: boolean, loadState: ComposeCountersState) =>
  resolveIssue(source, editing, loadState, {
    type: 'Ready',
    entries: [],
    isRefreshing: false,
    lastRefreshFailed: false,
  });

test('preview and sent reports share planned references, but only preview carries estimates', () => {
  const source = '.as @暁美ほむら; .st hp12mp10';
  const preview = prepare(source);
  const message = prepareStateCommand(parse(source), {
    mode: 'message',
    scopeId: 'scope',
    entries: [],
  });
  assert.ok(preview.type === 'Ready' && 'plans' in preview);
  assert.equal(message.type, 'Ready');
  assert.equal(preview.plans.length, 2);
  assert.deepEqual(message.plans, preview.plans);
  const previewEntity = preview.parsed.entities[0];
  const messageEntity = message.parsed.entities[0];
  assert.ok(
    previewEntity?.type === 'ComponentReport' && previewEntity.report.type === 'ChangePreview',
  );
  assert.deepEqual(
    previewEntity.report.items,
    preview.plans.map((plan) => plan.change),
  );
  assert.ok(messageEntity?.type === 'ComponentReport' && messageEntity.report.type === 'Change');
  assert.deepEqual(
    messageEntity.report.items,
    previewEntity.report.items.map((item) => item.component),
  );
  assert.equal(previewEntity.start, source.indexOf('.st'));
  assert.equal(previewEntity.len, source.length - previewEntity.start);
  assert.deepEqual(preview.parsed.asTarget, parse(source).asTarget);
});

test('errors expose plain diagnostics and never include mutation plans', () => {
  const source = '.st hp=1';
  const cases = [
    [prepare('.st hp=1.5'), { type: 'InvalidStateCommand' }],
    [prepare(source, { type: 'Unavailable' }), { type: 'MissingCharacter' }],
    [prepare(source, { type: 'Error' }), { type: 'LoadFailed' }],
    [
      prepare(
        source,
        {
          type: 'Ready',
          scopeId: 'scope',
          entries: [],
          canEdit: true,
          isRefreshing: false,
          lastRefreshFailed: false,
        },
        true,
      ),
      { type: 'EditingCommand' },
    ],
    [prepare('.st hp=1 mp-2'), { type: 'UnknownCounter', counterName: 'mp' }],
  ] as const;
  for (const [result, error] of cases) {
    assert.equal(result.type, 'Error');
    assert.deepEqual(result.error, error);
    assert.equal('plans' in result, false);
    assert.equal(
      result.parsed.entities.some((entity) => entity.type === 'ComponentReport'),
      false,
    );
  }
});

test('loading and stale input keep the parser result until the corresponding data is ready', () => {
  const source = '.st hp=1';
  const parsed = parse(source);
  assert.deepEqual(prepare(source, { type: 'Loading' }), { type: 'Pending', parsed });
  assert.deepEqual(
    prepareCounterPreview(parsed, {
      source: '.st hp=2',
      editing: false,
      loadState: {
        type: 'Ready',
        scopeId: 'scope',
        entries: [],
        canEdit: true,
        isRefreshing: false,
        lastRefreshFailed: false,
      },
    }),
    { type: 'Pending', parsed },
  );
  const snapshot = prepare('.st');
  assert.ok(snapshot.type === 'Ready' && 'plans' in snapshot);
  assert.deepEqual(snapshot.plans, []);
  const text = 'hello';
  assert.deepEqual(prepare(text), { type: 'NotApplicable', parsed: parse(text) });
  assert.deepEqual(snapshot.parsed.entities, [
    { type: 'ComponentReport', start: 0, len: 3, report: { type: 'Snapshot', items: [] } },
  ]);
});

test('creating a state named like the display name of another one is pointed out', () => {
  const ready: ComposeCountersState = {
    type: 'Ready',
    scopeId: 'scope',
    entries: [counterEntry('HP', '生命值')],
    canEdit: true,
    isRefreshing: false,
    lastRefreshFailed: false,
  };
  assert.deepEqual(resolveCommandIssue('.st HP3 生命值12', false, ready), {
    type: 'NewCounterNamedLikeDisplayName',
    counterName: '生命值',
  });
  assert.equal(resolveCommandIssue('.st HP12', false, ready), null);
  assert.equal(resolveCommandIssue('.st 力量12', false, ready), null);
});

test('variable rolls without a character fall back to ordinary text instead of reporting an issue', () => {
  assert.equal(resolveCommandIssue('.r hp', false, { type: 'Unavailable' }), null);
});

test('resolveCommandIssue reports variable roll load states and validates .st synchronously', () => {
  const ready: ComposeCountersState = {
    type: 'Ready',
    scopeId: 'scope',
    entries: [],
    canEdit: true,
    isRefreshing: false,
    lastRefreshFailed: false,
  };
  for (const source of ['.ra 侦查', '.r hp']) {
    assert.equal(resolveCommandIssue(source, false, ready), null, source);
    assert.deepEqual(
      resolveCommandIssue(source, false, { type: 'Loading' }),
      { type: 'LoadingCounters' },
      source,
    );
    assert.deepEqual(
      resolveCommandIssue(source, false, { type: 'Error' }),
      { type: 'LoadFailed' },
      source,
    );
  }
  assert.deepEqual(resolveCommandIssue('.st hp=1.5', false, ready), {
    type: 'InvalidStateCommand',
  });
  assert.deepEqual(resolveCommandIssue('.st hp=1', true, ready), { type: 'EditingCommand' });
  assert.deepEqual(resolveCommandIssue('.st hp=1', false, { type: 'Unavailable' }), {
    type: 'MissingCharacter',
  });
  assert.deepEqual(resolveCommandIssue('.st hp-2', false, ready), {
    type: 'UnknownCounter',
    counterName: 'hp',
  });
  assert.equal(resolveCommandIssue('.st hp=1', false, ready), null);
});

test('lastRefreshFailed downgrades data-dependent .st errors to LoadFailed while keeping InvalidName', () => {
  const stale: ComposeCountersState = {
    type: 'Ready',
    scopeId: 'scope',
    entries: [],
    canEdit: true,
    isRefreshing: false,
    lastRefreshFailed: true,
  };
  const missing = prepare('.st mp-2', stale);
  assert.equal(missing.type, 'Error');
  assert.deepEqual(missing.error, { type: 'LoadFailed' });
  assert.deepEqual(resolveCommandIssue('.st mp-2', false, stale), { type: 'LoadFailed' });

  const invalidName = prepare('.st $[a b]=1', stale);
  assert.equal(invalidName.type, 'Error');
  assert.deepEqual(invalidName.error, { type: 'InvalidName', counterName: 'a b' });
  assert.deepEqual(resolveCommandIssue('.st $[a b]=1', false, stale), {
    type: 'InvalidName',
    counterName: 'a b',
  });

  const valid = prepare('.st hp=1', stale);
  assert.equal(valid.type, 'Ready');
  assert.equal(resolveCommandIssue('.st hp=1', false, stale), null);
});
