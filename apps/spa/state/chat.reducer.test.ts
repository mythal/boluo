import assert from 'node:assert/strict';
import test from 'node:test';
import type { Preview, PreviewDiff } from '@boluo/api';
import { chatReducer, makeChatState } from './chat.reducer';
import { makeInitialChannelState } from './channel.reducer';
import { makeInitialComposeState } from './compose.reducer';

const ghostChannelId = 'ghost-channel';

test('resetGc only changes the target channel', () => {
  const state = {
    ...makeChatState('space-1', 1),
    channels: {
      a: { ...makeInitialChannelState('a'), scheduledGc: { lowerPos: 65 } },
      b: { ...makeInitialChannelState('b'), scheduledGc: { lowerPos: 100 } },
    },
  };

  const next = chatReducer(state, {
    type: 'resetGc',
    payload: { channelId: 'a', pos: 2 },
  });

  assert.deepStrictEqual(next.channels.a?.scheduledGc, { lowerPos: 2 });
  assert.strictEqual(next.channels.b, state.channels.b);
  assert.deepStrictEqual(next.channels.b?.scheduledGc, { lowerPos: 100 });
});

test('chatReducer stores messagePreview for unknown channel', () => {
  const state = makeChatState('space-1', 1);
  const preview: Preview = {
    id: 'preview-1',
    senderId: 'user-1',
    channelId: ghostChannelId,
    name: 'Alice',
    entities: [],
    pos: 1,
  };

  const next = chatReducer(state, {
    type: 'messagePreview',
    payload: { channelId: ghostChannelId, preview, timestamp: 1 },
  });

  const channel = next.channels[ghostChannelId];
  assert.ok(channel);
  assert.strictEqual(channel.previewMap[preview.senderId]?.id, preview.id);
});

test('chatReducer ignores messagePreviewDiff for unknown channel', () => {
  const state = makeChatState('space-1', 1);
  const diff: PreviewDiff = {
    sender: 'user-1',
    _: {
      ch: ghostChannelId,
      id: 'preview-1',
      ref: 1,
      v: 2,
      op: [],
    },
  };

  const next = chatReducer(state, {
    type: 'messagePreviewDiff',
    payload: { channelId: ghostChannelId, diff, timestamp: 1 },
  });

  assert.deepStrictEqual(next.channels, {});
});

test('chatReducer treats repeated initialized events as no-op', () => {
  const initial = makeChatState('space-1', 1);
  const initialized = chatReducer(initial, { type: 'initialized', payload: { at: 1 } });
  const repeated = chatReducer(initialized, { type: 'initialized', payload: { at: 2 } });

  assert.strictEqual(initial.context.initializedAt, null);
  assert.strictEqual(initialized.context.initializedAt, 1);
  assert.strictEqual(repeated, initialized);
  assert.strictEqual(repeated.context.sessionGeneration, 1);
});

test('chatReducer advances the session generation on reset and space changes', () => {
  const initial = makeChatState('space-1', 1);
  const reset = chatReducer(initial, { type: 'resetChatState', payload: {} });
  const changedSpace = chatReducer(reset, {
    type: 'enterSpace',
    payload: { spaceId: 'space-2' },
  });

  assert.strictEqual(reset.context.sessionGeneration, 2);
  assert.strictEqual(changedSpace.context.sessionGeneration, 3);
});

test('resetting the chat state keeps unsent messages', () => {
  const channelId = 'channel-1';
  const initial = {
    ...makeChatState('space-1', 1),
    channels: { other: makeInitialChannelState('other') },
  };
  const sending = chatReducer(initial, {
    type: 'messageSending',
    payload: {
      channelId,
      newMessage: { previewId: 'preview-1', channelId, name: 'Alice', text: 'Hi', inGame: false },
      sender: { id: 'user-1', isMaster: false },
      sendTime: 0,
      media: null,
      composeState: makeInitialComposeState(),
    },
  });
  assert.deepStrictEqual(sending.channels.other?.optimisticMessageMap, {});
  const failed = chatReducer(sending, {
    type: 'fail',
    payload: { failTo: { type: 'SEND' }, key: 'preview-1' },
  });

  const reset = chatReducer(failed, { type: 'resetChatState', payload: {} });

  assert.deepStrictEqual(Object.keys(reset.channels), [channelId]);
  const item = reset.channels[channelId]?.optimisticMessageMap['preview-1']?.item.item;
  assert.strictEqual(item?.failTo?.type, 'SEND');
});

test('every connection refreshes the documents of the space', () => {
  const connect = (state: ReturnType<typeof makeChatState>, timestamp: number) =>
    chatReducer(state, {
      type: 'update',
      payload: {
        mailbox: 'space-1',
        id: { timestamp, node: 0, seq: 0 },
        live: 'T',
        body: { type: 'INITIALIZED' },
      },
    });
  const refreshes = ({ effects }: ReturnType<typeof makeChatState>) =>
    effects.filter((effect) => effect.type === 'DOCUMENT_CHANGED' && effect.spaceId === 'space-1');

  const first = connect(makeChatState('space-1', 1), 1);
  assert.strictEqual(refreshes(first).length, 1);

  const handled = chatReducer(first, {
    type: 'effectsHandled',
    payload: { effectIds: first.effects.map(({ id }) => id) },
  });
  assert.strictEqual(refreshes(handled).length, 0);
  assert.strictEqual(refreshes(connect(handled, 2)).length, 1);
});
