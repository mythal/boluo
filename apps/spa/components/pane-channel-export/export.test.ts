import assert from 'node:assert/strict';
import test from 'node:test';
import { intl } from '../../test-helpers/intl';
import type { ChannelMemberWithUser, Message } from '@boluo/api';
import { computeColors, parseGameColor } from '@boluo/color';
import { normalizeVariableLookupKey, parse } from '@boluo/interpreter';
import { exportMessage, type ReadOutcome } from './export';

const exportText = (
  source: string,
  seed: number[],
  readOutcome?: ReadOutcome,
  env?: Parameters<typeof parse>[1],
) => {
  const { text, entities } = parse(source, env);
  const created = '2026-01-01T00:00:00Z';
  const message: Message = {
    id: 'message',
    senderId: 'user',
    channelId: 'channel',
    name: 'Player',
    seed,
    text,
    entities,
    created,
    modified: created,
    pos: 1,
    posP: 1,
    posQ: 1,
    color: '#000000',
  };
  const exported = exportMessage(intl, '', [], undefined, readOutcome)(message).entities;
  return exported.flatMap((entity) => (entity.type === 'Expr' ? [entity.exprText] : []));
};

test('exported dice pools show every die, its effect and the limits', () => {
  assert.deepEqual(exportText('.r 5d10s>=6 f=1', [1, 2, 3, 4]), [
    '5d10 [10✓, 8✓, 5, 4, 1✗] (✓≥6, ✗=1) ⇒ 1',
  ]);
  const [limited] = exportText('.r 100d10e2s>=8', [1, 2, 3, 4]);
  assert.match(limited!, /Limited to 64 starting dice, Stopped adding dice at 256/);
});

test('exported scripts show their result, or why there is none', () => {
  const env = {
    defaultDiceFace: 20,
    presets: {
      欲望骰: {
        name: '欲望骰',
        data: { kind: 'script', apiVersion: 1, scriptAssetId: 'asset', params: [], states: [] },
      },
    },
  } as const;
  const done: ReadOutcome = () => ({
    type: 'Done',
    value: 3,
    summary: [{ type: 'tag', text: 'Win', tone: 'positive' }],
    detail: [{ type: 'table', rows: [[[{ type: 'die', value: 10, faces: 10 }]]] }],
    changes: [],
  });
  const text = (readOutcome?: ReadOutcome) =>
    exportText('.r 欲望骰', [1, 2, 3, 4], readOutcome, {
      ...env,
      presets: { [normalizeVariableLookupKey('欲望骰')]: env.presets.欲望骰 as never },
    });
  assert.deepEqual(text(done), ['欲望骰: [✓Win]; 10 ⇒ 3']);
  assert.match(
    text(() => ({ type: 'Failed', failure: { type: 'OutOfSteps' } }))[0]!,
    /stopped because it ran for too long/,
  );
  assert.match(text()[0]!, /Failed to load the script/);
});

test('exported message color is the recorded color, or the default color of the sender', () => {
  const created = '2026-01-01T00:00:00Z';
  const base: Message = {
    id: 'message',
    senderId: 'user',
    channelId: 'channel',
    name: 'Hero',
    seed: [],
    text: '',
    entities: [],
    created,
    modified: created,
    pos: 1,
    posP: 1,
    posQ: 1,
    color: '',
    inGame: true,
  };
  const member = {
    user: { id: 'user', nickname: 'Alice', defaultColor: '#123456' },
    member: { characterName: 'Hero', isMaster: false },
  } as ChannelMemberWithUser;
  const convert = exportMessage(intl, '', [member]);
  const light = (seed: string, color: string) => computeColors(seed, parseGameColor(color)).light;

  assert.equal(convert(base).color, light('user', '#123456'));
  assert.equal(convert({ ...base, color: '#abcdef' }).color, light('user', '#abcdef'));

  // Random colors are seeded by the character, as in the chat.
  const random = { ...base, color: 'seed:1', characterId: 'character' };
  assert.notEqual(light('character', 'seed:1'), light('user', 'seed:1'));
  assert.equal(convert(random).color, light('character', 'seed:1'));
});
