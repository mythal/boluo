import { MessageStore } from './message-store';
import assert from 'node:assert/strict';
import test, { describe, type TestContext } from 'node:test';
import type { Message, Preview, PreviewDiff, PreviewDiffOp, PreviewDiffPost } from '@boluo/api';
import { parse } from '@boluo/interpreter';
import * as L from 'list';
import type { ChatReducerContext } from './chat.reducer';
import type { ChatAction, ChatActionUnion } from './chat.actions';
import type { PreviewItem, MessageItem } from './channel.types';
import type { ChannelState, OptimisticItem, OptimisticMessage } from './channel.reducer';
import { channelReducer, makeInitialChannelState } from './channel.reducer';
import { makeInitialComposeState } from './compose.reducer';

const context: ChatReducerContext = {
  initializedAt: 0,
  sessionGeneration: 1,
  spaceId: 'space-1',
};
const baseTime = '2024-01-01T00:00:00.000Z';
const userId = '9f8a416a-39ce-4ec9-8f6a-0d5a7b03b8b9';
const channelId = '0108d348-10f3-4dd9-9108-3ab969629f41';
const characterName = '橘アリス・マーガトロイド';
const draftSource = 'Po Pa Po Pa Po Pa Pan';

const messageId1 = '4bacc4aa-bd70-4b4d-b878-88fb8e163195';
const messageId2 = '8c4ad25f-27b0-45ab-8975-c32d38772211';
const messageId3 = '003572a3-26be-4424-8e2b-b467a9255a2e';
const previewId1 = '7df1fba8-91a4-4800-b4e0-c9c99a8222f8';

const makeMessage = (id: string, pos: number, overrides: Partial<Message> = {}): Message => ({
  id,
  senderId: userId,
  channelId,
  parentMessageId: null,
  name: characterName,
  mediaId: null,
  seed: [],
  inGame: true,
  isAction: false,
  isMaster: false,
  pinned: false,
  tags: [],
  folded: false,
  text: `text-${id}`,
  whisperToUsers: null,
  entities: [],
  created: baseTime,
  modified: baseTime,
  rev: 0,
  posP: pos,
  posQ: 1,
  pos,
  color: '#000000',
  ...overrides,
});

const makePreview = (id: string, pos: number, overrides: Partial<Preview> = {}): Preview => {
  const text = `preview-${id}`;
  return {
    id,
    senderId: userId,
    channelId,
    name: characterName,
    entities: [{ type: 'Text', start: 0, len: text.length }],
    text,
    pos,
    inGame: true,
    ...overrides,
  };
};

const toPreviewItem = (preview: Preview, timestamp = 1): PreviewItem => {
  const pos = Math.ceil(preview.pos);
  return {
    ...preview,
    pos,
    posP: pos,
    posQ: 1,
    type: 'PREVIEW',
    key: preview.senderId,
    timestamp,
  };
};

const makeMessageItem = (message: Message): MessageItem => ({
  ...message,
  type: 'MESSAGE',
  key: message.id,
});

const makeDiff = (
  previewId: string,
  ref: number,
  op: PreviewDiffOp[],
  overrides: Partial<PreviewDiffPost> = {},
): PreviewDiff => ({
  sender: userId,
  _: {
    ch: channelId,
    id: previewId,
    ref,
    v: ref + 1,
    op,
    ...overrides,
  },
});

const positions = (list: Iterable<MessageItem>): number[] =>
  Array.from(list, (message) => message.pos);

const muteWarn = (t: TestContext): void => {
  t.mock.method(console, 'warn', () => {});
};

const startInitialHistoryLoad = (state: ChannelState): ChannelState =>
  channelReducer(
    state,
    { type: 'initialHistoryLoadStarted', payload: { channelId: state.id } },
    context,
  );

describe('channelReducer', () => {
  test('uses the local speaker presentation for an optimistic edit', () => {
    const previous = makeMessageItem(
      makeMessage(messageId1, 1, {
        characterId: 'character-old',
        portraitId: 'portrait-old',
        inGame: false,
      }),
    );
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([previous]),
    };

    const next = channelReducer(
      state,
      {
        type: 'messageEditing',
        payload: {
          editMessage: {
            messageId: messageId1,
            text: 'edited text',
            attribution: {
              type: 'character',
              characterId: 'character-new',
              portraitId: 'portrait-new',
            },
          },
          speaker: {
            name: 'New Character',
            characterId: 'character-new',
            portraitId: 'portrait-new',
            inGame: true,
            color: 'preset:orange',
          },
          sendTime: 2,
          media: null,
          composeState: makeInitialComposeState(),
        },
      },
      context,
    );

    const optimistic = next.optimisticMessageMap[messageId1]?.item.item;
    if (optimistic?.type !== 'MESSAGE') assert.fail('expected an optimistic message');
    assert.equal(optimistic.name, 'New Character');
    assert.equal(optimistic.characterId, 'character-new');
    assert.equal(optimistic.portraitId, 'portrait-new');
    assert.equal(optimistic.color, 'preset:orange');
    assert.equal(optimistic.inGame, true);
    assert.equal(optimistic.text, 'edited text');
  });

  test('receiveMessage inserts in order and clears preview/optimistic entry', () => {
    const preview = toPreviewItem(makePreview(previewId1, 3));
    const optimisticMessage: OptimisticMessage = {
      ref: preview,
      item: {
        kind: 'SEND',
        optimisticPos: preview.pos,
        timestamp: 1,
        item: { ...makeMessageItem(makeMessage('optimistic', preview.pos)), optimistic: true },
      } satisfies OptimisticItem,
    };
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([
        makeMessageItem(makeMessage(messageId1, 1)),
        makeMessageItem(makeMessage(messageId2, 5)),
      ]),
      previewMap: { [preview.senderId]: preview },
      optimisticMessageMap: { [preview.id]: optimisticMessage },
    };

    const next = channelReducer(
      state,
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: preview.id,
          message: makeMessage(messageId3, 3),
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [1, 3, 5]);
    assert.deepStrictEqual(next.previewMap, {});
    assert.deepStrictEqual(next.optimisticMessageMap, {});
    assert.equal(next.messages.get(messageId3)?.isSentInThisSession, true);
    assert.equal(next.messages.get(messageId2)?.isSentInThisSession, undefined);
  });

  test('messageEdited reorders messages without adding reducer-level virtual list state', () => {
    const message1 = makeMessageItem(makeMessage(messageId1, 10));
    const message2 = makeMessageItem(makeMessage(messageId2, 12));
    const initial = makeInitialChannelState(channelId);
    const state = {
      ...initial,
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message1, message2]),
    };

    const next = channelReducer(
      state,
      {
        type: 'messageEdited',
        payload: {
          channelId,
          message: makeMessage(messageId2, 9, {
            modified: '2024-01-01T00:01:00.000Z',
          }),
          oldPos: message2.pos,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [9, 10]);
  });

  test('receiveMessage with duplicated pos resets messages and loading state', (t) => {
    muteWarn(t);
    const preview = toPreviewItem(makePreview('preview-dup', 1));
    const state: ChannelState = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL',
      messages: MessageStore.fromSortedOrThrow([
        makeMessageItem(makeMessage(messageId1, 1)),
        makeMessageItem(makeMessage(messageId2, 3)),
      ]),
      previewMap: { [preview.senderId]: preview },
      optimisticMessageMap: {
        [preview.id]: {
          ref: preview,
          item: {
            kind: 'SEND',
            optimisticPos: 1,
            timestamp: 1,
            item: makeMessageItem(makeMessage('optimistic', 1)),
          },
        },
      },
    };

    const next = channelReducer(
      state,
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: preview.id,
          message: makeMessage(messageId3, 1),
        },
      },
      context,
    );

    assert.strictEqual(next.messages.length, 0);
    assert.strictEqual(next.historyState, 'UNINITIALIZED');
    assert.strictEqual(next.messages.get(messageId1), undefined);
    assert.strictEqual(next.messages.get(messageId2), undefined);
    assert.deepStrictEqual(next.previewMap, {});
    assert.deepStrictEqual(next.optimisticMessageMap, {});
  });

  test('receiveMessage prepends when pos is above current top and fully loaded', () => {
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([
        makeMessageItem(makeMessage(messageId1, 10)),
        makeMessageItem(makeMessage(messageId2, 20)),
      ]),
    };

    const next = channelReducer(
      state,
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: null,
          message: makeMessage('incoming', 5),
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [5, 10, 20]);
  });

  test('receiveMessage above loaded top clears the sender preview', () => {
    const preview = toPreviewItem(makePreview(previewId1, 5));
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([
        makeMessageItem(makeMessage(messageId1, 10)),
        makeMessageItem(makeMessage(messageId2, 20)),
      ]),
      previewMap: { [preview.senderId]: preview },
    };

    const next = channelReducer(
      state,
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: preview.id,
          message: makeMessage(messageId3, 5),
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [5, 10, 20]);
    assert.deepStrictEqual(next.previewMap, {});
  });

  for (const { scenario, originalPos, neighborPos, modified } of [
    {
      scenario: 'after moving from an empty position',
      originalPos: 5,
      neighborPos: 10,
      modified: baseTime,
    },
    {
      scenario: 'after moving from an occupied position',
      originalPos: 5,
      neighborPos: 5,
      modified: baseTime,
    },
    {
      scenario: 'after editing at the same position',
      originalPos: 20,
      neighborPos: 10,
      modified: '2024-01-01T00:01:00.000Z',
    },
  ]) {
    test(`receiveMessage ignores an old creation event ${scenario}`, (t) => {
      const warn = t.mock.method(console, 'warn', () => {});
      const original = makeMessage(messageId1, originalPos);
      // Moves keep modified unchanged; content edits advance it.
      const current = makeMessageItem(makeMessage(messageId1, 20, { rev: 1, modified }));
      const preview = toPreviewItem(makePreview(previewId1, original.pos));
      const optimisticMessage: OptimisticMessage = {
        ref: preview,
        item: {
          kind: 'SEND',
          optimisticPos: original.pos,
          timestamp: 1,
          item: { ...makeMessageItem(original), optimistic: true },
        },
      };
      const state: ChannelState = {
        ...makeInitialChannelState(channelId),
        historyState: 'FULL',
        messages: MessageStore.fromSortedOrThrow([
          makeMessageItem(makeMessage(messageId2, neighborPos)),
          current,
          makeMessageItem(makeMessage(messageId3, 30)),
        ]),
        previewMap: { [preview.senderId]: preview },
        optimisticMessageMap: { [preview.id]: optimisticMessage },
      };

      const next = channelReducer(
        state,
        {
          type: 'receiveMessage',
          payload: {
            type: 'NEW_MESSAGE',
            channelId,
            previewId: preview.id,
            message: original,
          },
        },
        context,
      );

      assert.strictEqual(next.messages, state.messages);
      assert.strictEqual(next.historyState, state.historyState);
      assert.deepStrictEqual(next.previewMap, {});
      assert.deepStrictEqual(next.optimisticMessageMap, {});
      assert.strictEqual(warn.mock.callCount(), 0);
    });
  }

  test('receiveMessage resets when pos equals bottom', (t) => {
    muteWarn(t);
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([
        makeMessageItem(makeMessage(messageId1, 10)),
        makeMessageItem(makeMessage(messageId2, 20)),
      ]),
    };

    const next = channelReducer(
      state,
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: null,
          message: makeMessage('incoming', 20),
        },
      },
      context,
    );

    assert.strictEqual(next.messages.length, 0);
    assert.strictEqual(next.historyState, 'UNINITIALIZED');
  });

  test('receiveMessage duplicate at bottom boundary is ignored without resetting', () => {
    // Regression: HTTP snapshot puts message M at the bottom; the live WS event
    // for M then arrives with the same pos — must not wipe the whole list.
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([
        makeMessageItem(makeMessage(messageId1, 10)),
        makeMessageItem(makeMessage(messageId2, 20)),
      ]),
    };

    const next = channelReducer(
      state,
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: null,
          message: makeMessage(messageId2, 20),
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [10, 20]);
    assert.strictEqual(next.historyState, 'FULL');
  });

  test('receiveMessage different id at bottom boundary still resets', (t) => {
    muteWarn(t);
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([
        makeMessageItem(makeMessage(messageId1, 10)),
        makeMessageItem(makeMessage(messageId2, 20)),
      ]),
    };

    const next = channelReducer(
      state,
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: null,
          message: makeMessage('other', 20),
        },
      },
      context,
    );

    assert.strictEqual(next.messages.length, 0);
    assert.strictEqual(next.historyState, 'UNINITIALIZED');
  });

  test('receiveMessage recovers from an invalid position without throwing', (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const next = channelReducer(
      makeInitialChannelState(channelId),
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: null,
          message: makeMessage(messageId1, NaN),
        },
      },
      context,
    );
    assert.strictEqual(next.messages.length, 0);
    assert.strictEqual(next.historyState, 'UNINITIALIZED');
    assert.strictEqual(warn.mock.callCount(), 1);
    assert.deepStrictEqual(warn.mock.calls[0]?.arguments[1], {
      error: { type: 'INVALID_POSITION', id: messageId1, pos: NaN },
    });
  });

  test('receiveMessage before initial load keeps the message', () => {
    const state = makeInitialChannelState(channelId);

    const next = channelReducer(
      state,
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: null,
          message: makeMessage('incoming', 5),
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [5]);
    assert.strictEqual(next.historyState, 'UNINITIALIZED');
  });

  test('initialHistoryLoaded merges below a message received while the load was in flight', () => {
    // Regression: the snapshot was read before the raced-in message committed,
    // so the payload does not contain it. The kept message must survive the
    // merge with no gap and no duplication.
    const afterReceive = channelReducer(
      makeInitialChannelState(channelId),
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: null,
          message: makeMessage('raced-in', 5),
        },
      },
      context,
    );

    const staleSnapshot = channelReducer(
      afterReceive,
      {
        type: 'initialHistoryLoaded',
        payload: {
          messages: [makeMessage('m-4', 4), makeMessage('m-3', 3)],
          channelId,
          historyExhausted: false,
        },
      },
      context,
    );
    assert.deepStrictEqual(positions(staleSnapshot.messages), [3, 4, 5]);
    assert.strictEqual(staleSnapshot.historyState, 'PARTIAL');

    // The snapshot read after the commit contains the message; it must be
    // deduplicated by the merge.
    const freshSnapshot = channelReducer(
      afterReceive,
      {
        type: 'initialHistoryLoaded',
        payload: {
          messages: [makeMessage('raced-in', 5), makeMessage('m-4', 4), makeMessage('m-3', 3)],
          channelId,
          historyExhausted: false,
        },
      },
      context,
    );
    assert.deepStrictEqual(positions(freshSnapshot.messages), [3, 4, 5]);
    assert.strictEqual(freshSnapshot.historyState, 'PARTIAL');
  });

  test('initialHistoryLoaded replays buffered edits and deletes over a stale snapshot', () => {
    let state = startInitialHistoryLoad(makeInitialChannelState(channelId));
    state = channelReducer(
      state,
      {
        type: 'messageEdited',
        payload: {
          channelId,
          message: makeMessage(messageId2, 6, { rev: 1 }),
          oldPos: 2,
        },
      },
      context,
    );
    state = channelReducer(
      state,
      {
        type: 'messageDeleted',
        payload: { channelId, messageId: messageId2, pos: 6 },
      },
      context,
    );

    assert.strictEqual(state.messages.length, 0);
    assert.strictEqual(state.pendingMessageMutations.length, 2);

    const next = channelReducer(
      state,
      {
        type: 'initialHistoryLoaded',
        payload: {
          messages: [makeMessage(messageId3, 8), makeMessage(messageId2, 2)],
          channelId,
          historyExhausted: true,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [8]);
    assert.strictEqual(L.first(next.messages.ordered)?.id, messageId3);
    assert.strictEqual(next.historyState, 'FULL');
    assert.deepStrictEqual(next.pendingMessageMutations, []);
  });

  test('a newer same-ID receiveMessage replaces the loaded version without duplicating it', () => {
    const original = makeMessageItem(makeMessage(messageId1, 10));
    const state: ChannelState = {
      ...makeInitialChannelState(channelId),
      historyState: 'PARTIAL',
      messages: MessageStore.fromSortedOrThrow([original]),
    };
    const newer = makeMessage(messageId1, 20, { rev: 1 });
    const next = channelReducer(
      state,
      {
        type: 'receiveMessage',
        payload: { type: 'NEW_MESSAGE', channelId, previewId: null, message: newer },
      },
      context,
    );
    assert.deepStrictEqual(positions(next.messages), [20]);
    assert.strictEqual(next.messages.get(messageId1)?.rev, 1);
    assert.strictEqual(next.historyMutationGeneration, state.historyMutationGeneration + 1);
    assert.strictEqual(state.messages.get(messageId1), original);
  });

  test('history, live updates and deletion keep the message ID index synchronized', () => {
    let state = channelReducer(
      startInitialHistoryLoad(makeInitialChannelState(channelId)),
      {
        type: 'initialHistoryLoaded',
        payload: {
          channelId,
          historyExhausted: false,
          messages: [makeMessage(messageId1, 30, { rev: 1 }), makeMessage(messageId2, 20)],
        },
      },
      context,
    );
    assert.strictEqual(state.messages.get(messageId1)?.pos, 30);
    const loaded = state;
    state = channelReducer(
      state,
      {
        type: 'olderMessagesLoaded',
        payload: {
          channelId,
          before: 20,
          historyMutationGeneration: state.historyMutationGeneration,
          historyExhausted: true,
          messages: [makeMessage(messageId1, 10), makeMessage(messageId3, 5)],
        },
      },
      context,
    );
    assert.deepStrictEqual(positions(state.messages), [5, 20, 30]);
    assert.strictEqual(state.messages.get(messageId1)?.rev, 1);
    assert.strictEqual(state.messages.get(messageId3)?.pos, 5);
    state = channelReducer(
      state,
      {
        type: 'messageEdited',
        payload: { channelId, oldPos: 30, message: makeMessage(messageId1, 15, { rev: 2 }) },
      },
      context,
    );
    assert.deepStrictEqual(positions(state.messages), [5, 15, 20]);
    assert.strictEqual(state.messages.get(messageId1)?.pos, 15);
    assert.strictEqual(loaded.messages.get(messageId1)?.pos, 30);
    state = channelReducer(
      state,
      {
        type: 'messageDeleted',
        payload: { channelId, messageId: messageId1, pos: 15 },
      },
      context,
    );
    assert.strictEqual(state.messages.has(messageId1), false);
    assert.deepStrictEqual(positions(state.messages), [5, 20]);
  });

  test('initialHistoryLoaded applies a buffered edit to a live new message', () => {
    let state = channelReducer(
      startInitialHistoryLoad(makeInitialChannelState(channelId)),
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: null,
          message: makeMessage(messageId2, 5),
        },
      },
      context,
    );
    state = channelReducer(
      state,
      {
        type: 'messageEdited',
        payload: {
          channelId,
          message: makeMessage(messageId2, 7, { rev: 1 }),
          oldPos: 5,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(state.messages), [7]);
    assert.strictEqual(state.pendingMessageMutations.length, 1);

    const next = channelReducer(
      state,
      {
        type: 'initialHistoryLoaded',
        payload: {
          messages: [makeMessage(messageId2, 5), makeMessage(messageId1, 3)],
          channelId,
          historyExhausted: false,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [3, 7]);
    assert.strictEqual(L.last(next.messages.ordered)?.id, messageId2);
    assert.deepStrictEqual(next.pendingMessageMutations, []);
  });

  test('initialHistoryLoaded preserves a newer snapshot version', () => {
    const pendingState = channelReducer(
      startInitialHistoryLoad(makeInitialChannelState(channelId)),
      {
        type: 'messageEdited',
        payload: {
          channelId,
          message: makeMessage(messageId2, 6, { rev: 1 }),
          oldPos: 2,
        },
      },
      context,
    );

    const next = channelReducer(
      pendingState,
      {
        type: 'initialHistoryLoaded',
        payload: {
          messages: [makeMessage(messageId2, 8, { rev: 2 }), makeMessage(messageId1, 3)],
          channelId,
          historyExhausted: true,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [3, 8]);
    assert.strictEqual(L.last(next.messages.ordered)?.rev, 2);
    assert.deepStrictEqual(next.pendingMessageMutations, []);
  });

  test('initialHistoryLoaded retains the buffered edit that resets replay state', (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const editAction = {
      type: 'messageEdited',
      payload: {
        channelId,
        message: makeMessage(messageId2, 10, { rev: 1 }),
        oldPos: 20,
      },
    } as const;
    let state = channelReducer(
      startInitialHistoryLoad(makeInitialChannelState(channelId)),
      editAction,
      context,
    );

    state = channelReducer(
      state,
      {
        type: 'initialHistoryLoaded',
        payload: {
          messages: [makeMessage(messageId2, 20), makeMessage(messageId1, 10)],
          channelId,
          historyExhausted: true,
        },
      },
      context,
    );

    assert.strictEqual(state.historyState, 'UNINITIALIZED');
    assert.strictEqual(state.messages.length, 0);
    assert.deepStrictEqual(state.pendingMessageMutations, [editAction]);
    assert.strictEqual(warn.mock.callCount(), 1);

    state = channelReducer(
      startInitialHistoryLoad(state),
      {
        type: 'initialHistoryLoaded',
        payload: {
          messages: [makeMessage(messageId2, 10, { rev: 1 }), makeMessage(messageId1, 5)],
          channelId,
          historyExhausted: true,
        },
      },
      context,
    );

    assert.strictEqual(state.historyState, 'FULL');
    assert.deepStrictEqual(positions(state.messages), [5, 10]);
    assert.deepStrictEqual(state.pendingMessageMutations, []);
  });

  test('initialHistoryLoaded silently replays a buffered delete with a stale position', (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const pendingState = channelReducer(
      startInitialHistoryLoad(makeInitialChannelState(channelId)),
      {
        type: 'messageDeleted',
        payload: { channelId, messageId: messageId2, pos: 6 },
      },
      context,
    );

    const next = channelReducer(
      pendingState,
      {
        type: 'initialHistoryLoaded',
        payload: {
          messages: [makeMessage(messageId2, 2), makeMessage(messageId1, 1)],
          channelId,
          historyExhausted: true,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [1]);
    assert.strictEqual(warn.mock.callCount(), 0);
  });

  test('initialHistoryLoadFailed stops buffering while preserving live mutations', () => {
    let state = channelReducer(
      startInitialHistoryLoad(makeInitialChannelState(channelId)),
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: null,
          message: makeMessage(messageId2, 5),
        },
      },
      context,
    );
    state = channelReducer(
      state,
      {
        type: 'messageEdited',
        payload: {
          channelId,
          message: makeMessage(messageId2, 7, { rev: 1 }),
          oldPos: 5,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(state.messages), [7]);
    assert.strictEqual(state.historyState, 'INITIAL_LOADING');
    assert.strictEqual(state.pendingMessageMutations.length, 1);

    state = channelReducer(
      state,
      { type: 'initialHistoryLoadFailed', payload: { channelId } },
      context,
    );

    assert.strictEqual(state.historyState, 'UNINITIALIZED');
    assert.deepStrictEqual(state.pendingMessageMutations, []);

    state = channelReducer(
      state,
      {
        type: 'messageDeleted',
        payload: { channelId, messageId: messageId2, pos: 7 },
      },
      context,
    );
    assert.strictEqual(state.messages.length, 0);
    assert.deepStrictEqual(state.pendingMessageMutations, []);
  });

  test('initialHistoryLoadStarted is ignored before chat initialization', () => {
    const state = makeInitialChannelState(channelId);
    const next = channelReducer(
      state,
      { type: 'initialHistoryLoadStarted', payload: { channelId } },
      { ...context, initializedAt: null },
    );

    assert.strictEqual(next, state);
    assert.strictEqual(next.historyState, 'UNINITIALIZED');
  });

  test('messageEdited moves message to new position and removes optimistic placeholder', () => {
    const message1 = makeMessageItem(makeMessage(messageId1, 1));
    const message2 = makeMessageItem(makeMessage(messageId2, 3));
    const message3 = makeMessageItem(makeMessage(messageId3, 7));
    const optimisticMessage: OptimisticMessage = {
      ref: message2,
      item: {
        kind: 'EDIT',
        optimisticPos: message2.pos,
        timestamp: 1,
        item: { ...message2, optimistic: true },
      } satisfies OptimisticItem,
    };
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message1, message2, message3]),
      optimisticMessageMap: { [message2.id]: optimisticMessage },
    };

    const editedMessage = makeMessage(messageId2, 6, { modified: '2024-01-01T00:01:00.000Z' });
    const next = channelReducer(
      state,
      {
        type: 'messageEdited',
        payload: {
          channelId,
          message: editedMessage,
          oldPos: message2.pos,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [1, 6, 7]);
    const moved = L.nth(1, next.messages.ordered);
    assert.strictEqual(moved?.id, messageId2);
    assert.deepStrictEqual(next.optimisticMessageMap, {});
  });

  test('messageEdited removes loaded old copy when oldPos is outside the window', () => {
    const message1 = makeMessageItem(makeMessage(messageId1, 120));
    const message2 = makeMessageItem(makeMessage(messageId2, 200, { rev: 1 }));
    const message3 = makeMessageItem(makeMessage(messageId3, 220));
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'PARTIAL' as const,
      messages: MessageStore.fromSortedOrThrow([message1, message2, message3]),
    };

    const movedAgain = makeMessage(messageId2, 210, { rev: 2 });
    const next = channelReducer(
      state,
      {
        type: 'messageEdited',
        payload: {
          channelId,
          message: movedAgain,
          oldPos: 10,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [120, 210, 220]);
    assert.strictEqual(
      Array.from(next.messages).filter((message) => message.id === messageId2).length,
      1,
    );
  });

  test('messageEdited updates by ID when oldPos is stale', () => {
    const message1 = makeMessageItem(makeMessage(messageId1, 1));
    const message2 = makeMessageItem(makeMessage(messageId2, 3, { rev: 1 }));
    const message3 = makeMessageItem(makeMessage(messageId3, 7));
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message1, message2, message3]),
    };

    const updated = makeMessage(messageId2, 3, { text: 'updated', rev: 2 });
    const next = channelReducer(
      state,
      {
        type: 'messageEdited',
        payload: {
          channelId,
          message: updated,
          oldPos: 999,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [1, 3, 7]);
    const stored = L.nth(1, next.messages.ordered);
    assert.strictEqual(stored?.id, messageId2);
    assert.strictEqual(stored?.text, 'updated');
    assert.strictEqual(next.historyState, 'FULL');
  });

  test('messageEdited move keeps optimistic edit at the new position', () => {
    const message1 = makeMessageItem(makeMessage(messageId1, 1));
    const message2 = makeMessageItem(makeMessage(messageId2, 3));
    const message3 = makeMessageItem(makeMessage(messageId3, 7));
    const optimisticItem = {
      ...message2,
      text: 'optimistic edit',
      optimistic: true,
    } satisfies MessageItem;
    const optimisticMessage: OptimisticMessage = {
      ref: message2,
      item: {
        kind: 'EDIT',
        optimisticPos: message2.pos,
        timestamp: 1,
        item: optimisticItem,
      },
    };
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message1, message2, message3]),
      optimisticMessageMap: { [message2.id]: optimisticMessage },
    };

    const movedMessage = makeMessage(messageId2, 6, { rev: 1 });
    const next = channelReducer(
      state,
      {
        type: 'messageEdited',
        payload: {
          channelId,
          message: movedMessage,
          oldPos: message2.pos,
        },
      },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [1, 6, 7]);
    const optimistic = next.optimisticMessageMap[message2.id];
    assert.ok(optimistic);
    assert.strictEqual(optimistic.ref.type, 'MESSAGE');
    assert.strictEqual(optimistic.ref.pos, 6);
    assert.strictEqual(optimistic.ref.rev, 1);
    assert.strictEqual(optimistic.item.optimisticPos, 6);
    assert.strictEqual(optimistic.item.item.type, 'MESSAGE');
    assert.strictEqual(optimistic.item.item.text, 'optimistic edit');
    assert.strictEqual(optimistic.item.item.pos, 6);
    assert.strictEqual(optimistic.item.item.rev, 1);
  });

  test('messageEdited folded update keeps optimistic edit and merges server state', () => {
    const message = makeMessageItem(makeMessage(messageId1, 2));
    const optimisticItem = {
      ...message,
      text: 'optimistic edit',
      optimistic: true,
    } satisfies MessageItem;
    const optimisticMessage: OptimisticMessage = {
      ref: message,
      item: {
        kind: 'EDIT',
        optimisticPos: message.pos,
        timestamp: 1,
        item: optimisticItem,
      },
    };
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message]),
      optimisticMessageMap: { [message.id]: optimisticMessage },
    };

    const folded = makeMessage(messageId1, 2, { folded: true, rev: 1 });
    const next = channelReducer(
      state,
      { type: 'messageEdited', payload: { channelId, message: folded, oldPos: 2 } },
      context,
    );

    const stored = L.first(next.messages.ordered);
    assert.strictEqual(stored?.folded, true);
    const optimistic = next.optimisticMessageMap[message.id];
    assert.ok(optimistic);
    assert.strictEqual(optimistic.ref.type, 'MESSAGE');
    assert.strictEqual(optimistic.ref.folded, true);
    assert.strictEqual(optimistic.ref.rev, 1);
    assert.strictEqual(optimistic.item.item.type, 'MESSAGE');
    assert.strictEqual(optimistic.item.item.text, 'optimistic edit');
    assert.strictEqual(optimistic.item.item.folded, true);
    assert.strictEqual(optimistic.item.item.rev, 1);
  });

  test('messageEdited updates in place when position unchanged', () => {
    const message = makeMessageItem(makeMessage(messageId1, 2));
    const optimisticMessage: OptimisticMessage = {
      ref: message,
      item: {
        kind: 'EDIT',
        optimisticPos: 2,
        timestamp: 1,
        item: { ...message, optimistic: true },
      },
    };
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message]),
      optimisticMessageMap: { [message.id]: optimisticMessage },
    };

    const edited = makeMessage(messageId1, 2, {
      text: 'edited',
      modified: '2024-01-01T00:02:00.000Z',
    });
    const next = channelReducer(
      state,
      { type: 'messageEdited', payload: { channelId, message: edited, oldPos: 2 } },
      context,
    );

    assert.strictEqual(next.messages.length, 1);
    const only = L.first(next.messages.ordered);
    assert.strictEqual(only?.text, 'edited');
    assert.deepStrictEqual(next.optimisticMessageMap, {});
  });

  test('messageEdited preserves the partial history boundary when merging the oldest message', () => {
    const cases = [
      { loaded: [10, 20], destination: 10, expected: [10, 20] },
      { loaded: [10, 20], destination: 15, expected: [20] },
      { loaded: [10], destination: 5, expected: [] },
      { loaded: [10], destination: 15, expected: [15] },
    ];
    for (const { loaded, destination, expected } of cases) {
      const state = {
        ...makeInitialChannelState(channelId),
        historyState: 'PARTIAL' as const,
        messages: MessageStore.fromSortedOrThrow(
          loaded.map((pos, index) => makeMessageItem(makeMessage(`m-${index}`, pos))),
        ),
      };
      const next = channelReducer(
        state,
        {
          type: 'messageEdited',
          payload: { channelId, message: makeMessage('m-0', destination, { rev: 1 }), oldPos: 10 },
        },
        context,
      );
      assert.deepStrictEqual(positions(next.messages), expected);
      assert.strictEqual(next.historyState, 'PARTIAL');
    }
  });

  test('messageEdited ignores older updates', () => {
    const message = makeMessageItem(
      makeMessage(messageId1, 2, { modified: '2024-01-01T00:02:00.000Z', rev: 2 }),
    );
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message]),
    };

    const older = makeMessage(messageId1, 2, {
      modified: '2024-01-01T00:01:00.000Z',
      rev: 1,
    });
    const next = channelReducer(
      state,
      { type: 'messageEdited', payload: { channelId, message: older, oldPos: 2 } },
      context,
    );

    assert.strictEqual(next.messages, state.messages);
    assert.strictEqual(next.historyMutationGeneration, state.historyMutationGeneration + 1);
  });

  test('messageEdited ignores stale move events by rev', () => {
    const message = makeMessageItem(makeMessage(messageId1, 4, { rev: 2 }));
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message]),
    };

    const staleMove = makeMessage(messageId1, 2, { rev: 1 });
    const next = channelReducer(
      state,
      { type: 'messageEdited', payload: { channelId, message: staleMove, oldPos: 4 } },
      context,
    );

    assert.strictEqual(next.messages, state.messages);
    assert.strictEqual(next.historyMutationGeneration, state.historyMutationGeneration + 1);
  });

  test('messageEdited move follows edit previews to the new position', () => {
    // Regression: moving a message keeps the content edit timestamp, and the
    // edit preview in previewMap used to point at the stale position.
    const message1 = makeMessageItem(makeMessage(messageId1, 1));
    const message2 = makeMessageItem(makeMessage(messageId2, 3));
    const editPreview = toPreviewItem(
      makePreview(messageId2, 3, {
        senderId: 'editing-user',
        edit: { time: message2.modified, p: 3, q: 1 },
      }),
    );
    const unrelatedPreview = toPreviewItem(
      makePreview('unrelated-preview', 9, { senderId: 'other-user' }),
    );
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message1, message2]),
      previewMap: {
        [editPreview.senderId]: editPreview,
        [unrelatedPreview.senderId]: unrelatedPreview,
      },
    };

    // A move keeps `modified` unchanged while bumping `rev`.
    const moved = makeMessage(messageId2, 6, { rev: 1 });
    const next = channelReducer(
      state,
      { type: 'messageEdited', payload: { channelId, message: moved, oldPos: 3 } },
      context,
    );

    assert.deepStrictEqual(positions(next.messages), [1, 6]);
    const syncedPreview = next.previewMap['editing-user'];
    assert.ok(syncedPreview);
    assert.strictEqual(syncedPreview.pos, 6);
    assert.strictEqual(syncedPreview.posP, 6);
    assert.strictEqual(syncedPreview.posQ, 1);
    assert.strictEqual(next.previewMap['other-user'], unrelatedPreview);
  });

  test('messageEdited real edit leaves stale edit previews untouched', () => {
    const message = makeMessageItem(makeMessage(messageId1, 2));
    const editPreview = toPreviewItem(
      makePreview(messageId1, 2, {
        senderId: 'editing-user',
        edit: { time: message.modified, p: 2, q: 1 },
      }),
    );
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message]),
      previewMap: { [editPreview.senderId]: editPreview },
    };

    const edited = makeMessage(messageId1, 2, {
      text: 'edited',
      modified: '2024-01-01T00:05:00.000Z',
      rev: 1,
    });
    const next = channelReducer(
      state,
      { type: 'messageEdited', payload: { channelId, message: edited, oldPos: 2 } },
      context,
    );

    assert.strictEqual(L.first(next.messages.ordered)?.text, 'edited');
    assert.strictEqual(next.previewMap['editing-user'], editPreview);
  });

  test('messageEdited collision resets messages', (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const message1 = makeMessageItem(makeMessage(messageId1, 1));
    const message2 = makeMessageItem(makeMessage(messageId2, 3));
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([message1, message2]),
    };

    const moved = makeMessage(messageId1, 3, { modified: '2024-01-01T00:03:00.000Z' });
    const next = channelReducer(
      state,
      { type: 'messageEdited', payload: { channelId, message: moved, oldPos: 1 } },
      context,
    );

    assert.strictEqual(next.messages.length, 0);
    assert.strictEqual(next.historyState, 'UNINITIALIZED');
    assert.strictEqual(warn.mock.callCount(), 1);
    assert.strictEqual(warn.mock.calls[0]?.arguments[0], 'Unexpected message position in editing');
  });

  test('a burst of actions only schedules GC until an explicit execution request', (t) => {
    t.mock.method(console, 'debug', () => {});
    const longMessages = Array.from({ length: 130 }, (_, index) =>
      makeMessageItem(makeMessage(`m-${index + 1}`, index + 1)),
    );
    let state: ChannelState = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL',
      messages: MessageStore.fromSortedOrThrow(longMessages),
    };
    const tick: ChatAction<'messageDeleted'> = {
      type: 'messageDeleted',
      payload: { channelId, messageId: 'missing', pos: 0 },
    };
    state = channelReducer(state, tick, context);
    assert.deepStrictEqual(state.scheduledGc, { lowerPos: 65 });
    const beforeGc = state.messages;
    for (let i = 0; i < 16; i++) state = channelReducer(state, tick, context);
    assert.deepStrictEqual(state.scheduledGc, { lowerPos: 65 });
    assert.strictEqual(state.messages, beforeGc);

    const collected = channelReducer(
      state,
      { type: 'runGc', payload: { channelId, lowerPos: 65 } },
      context,
    );
    assert.strictEqual(collected.scheduledGc, null);
    assert.strictEqual(collected.historyState, 'PARTIAL');
    assert.strictEqual(collected.messages.length, 67);
    assert.strictEqual(L.first(collected.messages.ordered)?.pos, 64);
    for (const item of longMessages) {
      assert.strictEqual(collected.messages.get(item.id), item.pos < 64 ? undefined : item);
    }
    assert.strictEqual(
      channelReducer(collected, { type: 'runGc', payload: { channelId, lowerPos: 65 } }, context),
      collected,
    );
  });

  test('a viewport reset rejects the old GC request and allows collection at the new boundary', (t) => {
    t.mock.method(console, 'debug', () => {});
    let state: ChannelState = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow(
        Array.from({ length: 130 }, (_, i) => makeMessageItem(makeMessage(`m-${i + 1}`, i + 1))),
      ),
      scheduledGc: { lowerPos: 65 },
    };
    const request: ChatAction<'runGc'> = { type: 'runGc', payload: { channelId, lowerPos: 65 } };
    state = channelReducer(state, { type: 'resetGc', payload: { channelId, pos: 10 } }, context);
    assert.strictEqual(channelReducer(state, request, context), state);
    const collected = channelReducer(
      state,
      { type: 'runGc', payload: { channelId, lowerPos: 10 } },
      context,
    );
    assert.strictEqual(collected.messages.length, 122);
    assert.ok(collected.messages.has('m-10'));
    assert.strictEqual(collected.scheduledGc, null);
  });

  test('GC does not immediately reschedule when a protected boundary leaves many messages', (t) => {
    t.mock.method(console, 'debug', () => {});
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow(
        Array.from({ length: 200 }, (_, i) => makeMessageItem(makeMessage(`m-${i + 1}`, i + 1))),
      ),
      scheduledGc: { lowerPos: 10 },
    };
    const next = channelReducer(
      state,
      { type: 'runGc', payload: { channelId, lowerPos: 10 } },
      context,
    );
    assert.strictEqual(next.messages.length, 192);
    assert.strictEqual(next.scheduledGc, null);
  });

  test('messagePreview marks collision when position overlaps existing message', () => {
    const preview = makePreview('preview-collision', 2);
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([makeMessageItem(makeMessage(messageId1, 2))]),
      collidedPreviewIdSet: new Set<string>(),
    };

    const next = channelReducer(
      state,
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 1 } },
      context,
    );

    assert.ok(next.collidedPreviewIdSet.has(preview.id));
    const previewItem = next.previewMap[preview.senderId];
    assert.ok(previewItem);
    assert.strictEqual(previewItem.pos, 2);
  });

  test('messagePreview keeps the activity time for an equivalent keyframe', () => {
    const previousPreview = toPreviewItem(makePreview(previewId1, 12, { v: 1 }), 1);
    const state = {
      ...makeInitialChannelState(channelId),
      previewMap: { [previousPreview.senderId]: previousPreview },
    };
    const preview = makePreview(previewId1, 13, { v: 2 });

    const next = channelReducer(
      state,
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 2 } },
      context,
    );

    const previewItem = next.previewMap[preview.senderId];
    assert.ok(previewItem);
    assert.strictEqual(previewItem.timestamp, 1);
    assert.strictEqual(previewItem.v, 2);
    assert.strictEqual(previewItem.pos, 13);
  });

  test('messagePreview refreshes the activity time when content changes', () => {
    const previousPreview = toPreviewItem(makePreview(previewId1, 12), 1);
    const state = {
      ...makeInitialChannelState(channelId),
      previewMap: { [previousPreview.senderId]: previousPreview },
    };
    const preview = makePreview(previewId1, 12, {
      text: 'updated',
      entities: [{ type: 'Text', start: 0, len: 7 }],
    });

    const next = channelReducer(
      state,
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 2 } },
      context,
    );

    assert.strictEqual(next.previewMap[preview.senderId]?.timestamp, 2);
  });

  test('messagePreview removes cleared preview from previewMap', () => {
    const cases: Array<Partial<Preview>> = [
      { text: '', entities: [] },
      { text: '   ', entities: [{ type: 'Text', start: 0, len: 3 }] },
      { text: 'not parsed', entities: [] },
    ];

    for (const overrides of cases) {
      const previousPreview = toPreviewItem(makePreview(previewId1, 12));
      const state = {
        ...makeInitialChannelState(channelId),
        previewMap: { [previousPreview.senderId]: previousPreview },
        collidedPreviewIdSet: new Set([previewId1]),
      };
      const clearPreview = makePreview(previewId1, 0, overrides);

      const next = channelReducer(
        state,
        { type: 'messagePreview', payload: { channelId, preview: clearPreview, timestamp: 2 } },
        context,
      );

      assert.deepStrictEqual(next.previewMap, {}, JSON.stringify(overrides));
      assert.strictEqual(next.collidedPreviewIdSet.has(previewId1), false);
    }
  });

  test('messagePreview edit with mismatched metadata is ignored', () => {
    const message = makeMessageItem(
      makeMessage(messageId1, 2, { modified: '2024-01-01T00:01:00.000Z' }),
    );
    const preview = makePreview(messageId1, 2, {
      edit: { time: '2024-01-01T00:02:00.000Z', p: 1, q: 1 },
      senderId: 'other-user',
    });
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([message]),
      previewMap: {},
      collidedPreviewIdSet: new Set<string>(),
    };

    const next = channelReducer(
      state,
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 1 } },
      context,
    );

    assert.strictEqual(Object.keys(next.previewMap).length, 0);
    assert.strictEqual(next.collidedPreviewIdSet.size, 0);
  });

  test('messagePreview edit attaches preview when metadata matches message', () => {
    const message = makeMessageItem(
      makeMessage(messageId1, 4, { modified: '2024-01-01T00:01:00.000Z' }),
    );
    const preview = makePreview(messageId1, 4, {
      edit: { time: message.modified, p: 1, q: 1 },
      senderId: message.senderId,
    });
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([message]),
      previewMap: {},
      collidedPreviewIdSet: new Set<string>(),
    };

    const next = channelReducer(
      state,
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 5 } },
      context,
    );

    const previewItem = next.previewMap[preview.senderId];
    assert.ok(previewItem);
    assert.strictEqual(previewItem.pos, message.pos);
    assert.strictEqual(previewItem.timestamp, 5);
  });

  test('messagePreview edit is retained when target message is not loaded', () => {
    const preview = makePreview(messageId1, 999, {
      v: 1,
      edit: { time: '2024-01-01T00:01:00.000Z', p: 8, q: 2 },
      senderId: userId,
      text: 'editing',
    });
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.empty(),
      previewMap: {},
      collidedPreviewIdSet: new Set<string>(),
    };

    const next = channelReducer(
      state,
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 5 } },
      context,
    );

    const previewItem = next.previewMap[preview.senderId];
    assert.ok(previewItem);
    assert.strictEqual(previewItem.id, preview.id);
    assert.strictEqual(previewItem.pos, 4);
    assert.strictEqual(previewItem.posP, 8);
    assert.strictEqual(previewItem.posQ, 2);
    assert.strictEqual(previewItem.timestamp, 5);
  });

  test('messagePreview rounds fractional pos', () => {
    const preview = makePreview('preview-fraction', 2.4);
    const next = channelReducer(
      makeInitialChannelState(channelId),
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 10 } },
      context,
    );

    const entry = next.previewMap[preview.senderId];
    assert.ok(entry);
    assert.strictEqual(entry.pos, 3);
    assert.strictEqual(entry.posP, 3);
    assert.strictEqual(entry.posQ, 1);
    assert.strictEqual(entry.timestamp, 10);
  });

  test('messagePreviewDiff applies splice op and uses provided entities', () => {
    const preview = makePreview(previewId1, 1, { v: 1, text: 'hello', name: 'Alice' });
    const baseState = channelReducer(
      makeInitialChannelState(channelId),
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 1 } },
      context,
    );
    const diffEntities: Preview['entities'] = [{ type: 'Text', start: 0, len: 2 }];
    const diff = makeDiff(preview.id, 1, [{ type: 'SPLICE', i: 0, len: 5, _: 'hi' }], {
      v: 2,
      xs: diffEntities,
    });
    const next = channelReducer(
      baseState,
      { type: 'messagePreviewDiff', payload: { channelId, diff, timestamp: 2 } },
      context,
    );

    const previewItem = next.previewMap[preview.senderId];
    assert.ok(previewItem);
    assert.strictEqual(previewItem.text, 'hi');
    assert.deepStrictEqual(previewItem.entities, diffEntities);
    assert.strictEqual(previewItem.v, 2);
    assert.strictEqual(previewItem.timestamp, 2);
  });

  test('messagePreviewDiff applies append op and parses entities when xs empty', () => {
    const preview = makePreview(previewId1, 1, { v: 1, text: 'hi', name: 'Alice' });
    const baseState = channelReducer(
      makeInitialChannelState(channelId),
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 1 } },
      context,
    );
    const diff = makeDiff(preview.id, 1, [{ type: 'A', _: '!' }], { v: 2, xs: [] });
    const next = channelReducer(
      baseState,
      { type: 'messagePreviewDiff', payload: { channelId, diff, timestamp: 2 } },
      context,
    );

    const previewItem = next.previewMap[preview.senderId];
    assert.ok(previewItem);
    assert.strictEqual(previewItem.text, 'hi!');
    assert.deepStrictEqual(previewItem.entities, parse('hi!').entities);
  });

  test('messagePreviewDiff applies name change', () => {
    const preview = makePreview(previewId1, 1, { v: 1, text: 'hello', name: 'Alice' });
    const baseState = channelReducer(
      makeInitialChannelState(channelId),
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 1 } },
      context,
    );
    const diff = makeDiff(preview.id, 1, [{ type: 'NAME', name: 'Bob' }], {
      v: 2,
      xs: parse('hello').entities,
    });
    const next = channelReducer(
      baseState,
      { type: 'messagePreviewDiff', payload: { channelId, diff, timestamp: 2 } },
      context,
    );

    const previewItem = next.previewMap[preview.senderId];
    assert.ok(previewItem);
    assert.strictEqual(previewItem.name, 'Bob');
    assert.strictEqual(previewItem.text, 'hello');
  });

  test('messagePreviewDiff applies multiple diffs against keyframe', () => {
    const preview = makePreview(previewId1, 1, { v: 1, text: 'hello', name: 'Alice' });
    let state = channelReducer(
      makeInitialChannelState(channelId),
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 1 } },
      context,
    );
    const diff1Text = 'hello world';
    const diff1 = makeDiff(preview.id, 1, [{ type: 'A', _: ' world' }], {
      v: 2,
      xs: parse(diff1Text).entities,
    });
    state = channelReducer(
      state,
      { type: 'messagePreviewDiff', payload: { channelId, diff: diff1, timestamp: 2 } },
      context,
    );

    const diff2Text = 'hi';
    const diff2 = makeDiff(preview.id, 1, [{ type: 'SPLICE', i: 0, len: 5, _: 'hi' }], {
      v: 3,
      xs: parse(diff2Text).entities,
    });
    const next = channelReducer(
      state,
      { type: 'messagePreviewDiff', payload: { channelId, diff: diff2, timestamp: 3 } },
      context,
    );

    const previewItem = next.previewMap[preview.senderId];
    assert.ok(previewItem);
    assert.strictEqual(previewItem.text, diff2Text);
    assert.strictEqual(previewItem.v, 3);
  });

  test('messagePreviewDiff is ignored when sender preview does not exist', () => {
    const state = makeInitialChannelState(channelId);
    const diff = makeDiff(previewId1, 1, [{ type: 'A', _: ' world' }], { v: 2 });

    const next = channelReducer(
      state,
      { type: 'messagePreviewDiff', payload: { channelId, diff, timestamp: 2 } },
      context,
    );

    assert.strictEqual(next, state);
  });

  test('messagePreviewDiff ignores id/ref mismatch against keyframe', () => {
    const preview = makePreview(previewId1, 1, { v: 1, text: 'hello', name: 'Alice' });
    const baseState = channelReducer(
      makeInitialChannelState(channelId),
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 1 } },
      context,
    );
    const mismatchedId = makeDiff('another-preview-id', 1, [{ type: 'A', _: ' world' }], { v: 2 });
    const mismatchedRef = makeDiff(preview.id, 999, [{ type: 'A', _: ' world' }], { v: 2 });

    const nextFromMismatchedId = channelReducer(
      baseState,
      { type: 'messagePreviewDiff', payload: { channelId, diff: mismatchedId, timestamp: 2 } },
      context,
    );
    const nextFromMismatchedRef = channelReducer(
      baseState,
      { type: 'messagePreviewDiff', payload: { channelId, diff: mismatchedRef, timestamp: 2 } },
      context,
    );

    assert.deepStrictEqual(nextFromMismatchedId, baseState);
    assert.deepStrictEqual(nextFromMismatchedRef, baseState);
  });

  test('messagePreviewDiff ignores stale version', () => {
    const preview = makePreview(previewId1, 1, { v: 2, text: 'hello', name: 'Alice' });
    const baseState = channelReducer(
      makeInitialChannelState(channelId),
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 1 } },
      context,
    );
    const staleDiff = makeDiff(preview.id, 2, [{ type: 'A', _: ' world' }], { v: 2 });

    const next = channelReducer(
      baseState,
      { type: 'messagePreviewDiff', payload: { channelId, diff: staleDiff, timestamp: 2 } },
      context,
    );

    assert.deepStrictEqual(next, baseState);
  });

  test('messagePreviewDiff ignores invalid ops', () => {
    const preview = makePreview(previewId1, 1, { v: 1, text: 'hello', name: 'Alice' });
    const baseState = channelReducer(
      makeInitialChannelState(channelId),
      { type: 'messagePreview', payload: { channelId, preview, timestamp: 1 } },
      context,
    );
    const invalidDiff = makeDiff(preview.id, 1, [{ type: 'SPLICE', i: 999, len: 1, _: 'x' }], {
      v: 2,
    });

    const next = channelReducer(
      baseState,
      { type: 'messagePreviewDiff', payload: { channelId, diff: invalidDiff, timestamp: 2 } },
      context,
    );

    assert.deepStrictEqual(next, baseState);
  });

  test('fail on SEND attaches failTo to optimistic message', () => {
    const optimisticMessage: OptimisticMessage = {
      ref: makeMessageItem(makeMessage('ref', 1)),
      item: {
        kind: 'SEND',
        optimisticPos: 1,
        timestamp: 1,
        item: { ...makeMessageItem(makeMessage('optimistic', 1)), optimistic: true },
      },
    };
    const state = {
      ...makeInitialChannelState(channelId),
      optimisticMessageMap: { ref: optimisticMessage },
    };

    const next = channelReducer(
      state,
      { type: 'fail', payload: { failTo: { type: 'SEND' }, key: 'ref' } },
      context,
    );

    const updated = next.optimisticMessageMap['ref']?.item.item;
    assert.ok(updated);
    assert.strictEqual(updated.failTo?.type, 'SEND');
  });

  test('matching EDIT fail clears optimistic edit without marking the stored message', () => {
    const message = makeMessageItem(makeMessage(messageId1, 1));
    const optimistic: OptimisticMessage = {
      ref: message,
      item: { kind: 'EDIT', optimisticPos: 1, timestamp: 1, item: message },
    };
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([message]),
      optimisticMessageMap: { [message.id]: optimistic },
    };

    const next = channelReducer(
      state,
      {
        type: 'fail',
        payload: { failTo: { type: 'EDIT' }, key: message.id, timestamp: 1 },
      },
      context,
    );

    const stored = L.first(next.messages.ordered);
    assert.strictEqual(stored?.failTo, undefined);
    assert.deepStrictEqual(next.optimisticMessageMap, {});
  });

  test('stale EDIT fail does not clear a newer optimistic edit', () => {
    const message = makeMessageItem(makeMessage(messageId1, 1));
    const optimistic: OptimisticMessage = {
      ref: message,
      item: {
        kind: 'EDIT',
        optimisticPos: 1,
        timestamp: 2,
        item: { ...message, optimistic: true },
      },
    };
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([message]),
      optimisticMessageMap: { [message.id]: optimistic },
    };

    const next = channelReducer(
      state,
      {
        type: 'fail',
        payload: { failTo: { type: 'EDIT' }, key: message.id, timestamp: 1 },
      },
      context,
    );

    assert.strictEqual(next, state);
    assert.strictEqual(next.optimisticMessageMap[message.id], optimistic);
    assert.strictEqual(L.first(next.messages.ordered)?.failTo, undefined);
  });

  test('stale MOVE fail is ignored after the message rev advances', () => {
    const message = makeMessageItem(makeMessage(messageId1, 2, { rev: 1 }));
    const optimistic: OptimisticMessage = {
      ref: makeMessageItem(makeMessage(messageId1, 1, { rev: 0 })),
      item: { kind: 'MOVE', optimisticPos: 2, timestamp: 1, item: message },
    };
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([message]),
      optimisticMessageMap: { [message.id]: optimistic },
    };

    const next = channelReducer(
      state,
      {
        type: 'fail',
        payload: { failTo: { type: 'MOVE' }, key: message.id, baseRev: 0, basePos: [1, 1] },
      },
      context,
    );

    const stored = L.first(next.messages.ordered);
    assert.strictEqual(stored?.failTo, undefined);
    assert.deepStrictEqual(next.optimisticMessageMap, {});
  });

  test('MOVE fail still marks the message when rev has not advanced', () => {
    const message = makeMessageItem(makeMessage(messageId1, 1, { rev: 0 }));
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([message]),
    };

    const next = channelReducer(
      state,
      {
        type: 'fail',
        payload: { failTo: { type: 'MOVE' }, key: message.id, baseRev: 0, basePos: [1, 1] },
      },
      context,
    );

    const stored = L.first(next.messages.ordered);
    assert.strictEqual(stored?.failTo?.type, 'MOVE');
  });

  test('MOVE fail still marks the message when only rev advanced', () => {
    const message = makeMessageItem(makeMessage(messageId1, 1, { rev: 1 }));
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([message]),
    };

    const next = channelReducer(
      state,
      {
        type: 'fail',
        payload: { failTo: { type: 'MOVE' }, key: message.id, baseRev: 0, basePos: [1, 1] },
      },
      context,
    );

    const stored = L.first(next.messages.ordered);
    assert.strictEqual(stored?.failTo?.type, 'MOVE');
  });

  test('unsorted history responses reset history', (t) => {
    const warn = t.mock.method(console, 'warn', () => {});
    const state = startInitialHistoryLoad(makeInitialChannelState(channelId));
    const next = channelReducer(
      state,
      {
        type: 'initialHistoryLoaded',
        payload: {
          channelId,
          historyExhausted: true,
          messages: [
            makeMessage(messageId1, 3),
            makeMessage(messageId2, 1),
            makeMessage(messageId3, 4),
          ],
        },
      },
      context,
    );
    assert.strictEqual(next.messages.length, 0);
    assert.strictEqual(next.historyState, 'UNINITIALIZED');
    assert.strictEqual(warn.mock.callCount(), 1);
    assert.strictEqual(warn.mock.calls[0]?.arguments[0], 'Invalid message history page');
  });

  test('resetGc lowers threshold when new lower pos provided', () => {
    const state = {
      ...makeInitialChannelState(channelId),
      scheduledGc: { lowerPos: 100 },
    };

    const next = channelReducer(
      state,
      { type: 'resetGc', payload: { channelId, pos: 80 } },
      context,
    );

    assert.strictEqual(next.scheduledGc?.lowerPos, 80);
  });

  test('resetGc no-op when higher pos provided or no scheduledGc', () => {
    const withGc = channelReducer(
      {
        ...makeInitialChannelState(channelId),
        scheduledGc: { lowerPos: 50 },
      },
      { type: 'resetGc', payload: { channelId, pos: 70 } },
      context,
    );
    assert.strictEqual(withGc.scheduledGc?.lowerPos, 50);

    const withoutGc = channelReducer(
      makeInitialChannelState(channelId),
      { type: 'resetGc', payload: { channelId, pos: 10 } },
      context,
    );
    assert.strictEqual(withoutGc.scheduledGc, null);
  });

  test('setOptimisticMessage and removeOptimisticMessage manage map entries', () => {
    const optimistic: OptimisticMessage = {
      ref: makeMessageItem(makeMessage('ref', 1)),
      item: {
        kind: 'EDIT',
        optimisticPos: 1,
        timestamp: 1,
        item: makeMessageItem(makeMessage('ref', 1)),
      },
    };
    const withEntry = channelReducer(
      makeInitialChannelState(channelId),
      { type: 'setOptimisticMessage', payload: optimistic },
      context,
    );
    assert.ok(withEntry.optimisticMessageMap[optimistic.ref.id]);

    const cleared = channelReducer(
      withEntry,
      {
        type: 'removeOptimisticMessage',
        payload: { id: optimistic.ref.id, timestamp: optimistic.item.timestamp },
      },
      context,
    );
    assert.deepStrictEqual(cleared.optimisticMessageMap, {});
  });

  test('removeOptimisticMessage does not remove a newer optimistic operation', () => {
    const optimistic: OptimisticMessage = {
      ref: makeMessageItem(makeMessage('ref', 1)),
      item: {
        kind: 'EDIT',
        optimisticPos: 1,
        timestamp: 2,
        item: makeMessageItem(makeMessage('ref', 1)),
      },
    };
    const state = {
      ...makeInitialChannelState(channelId),
      optimisticMessageMap: { [optimistic.ref.id]: optimistic },
    };

    const next = channelReducer(
      state,
      { type: 'removeOptimisticMessage', payload: { id: optimistic.ref.id, timestamp: 1 } },
      context,
    );

    assert.strictEqual(next, state);
    assert.strictEqual(next.optimisticMessageMap[optimistic.ref.id], optimistic);
  });

  test('messageSending without preview ID does not set optimistic message', () => {
    const next = channelReducer(
      makeInitialChannelState(channelId),
      {
        type: 'messageSending',
        payload: {
          channelId,
          newMessage: {
            previewId: null,
            channelId,
            name: characterName,
            text: draftSource,
            inGame: true,
          },
          sender: { id: userId, isMaster: false },
          sendTime: Date.parse(baseTime),
          media: null,
          composeState: {
            previewId: 'preview',
            source: draftSource,
            media: null,
            whisperTo: undefined,
            focused: false,
            range: [0, 0],
            composingAt: null,
            edit: null,
            selectedCharacterPortrait: null,
          },
        },
      },
      context,
    );

    assert.deepStrictEqual(next.optimisticMessageMap, {});
  });

  test('messageSending attaches optimistic entry when preview exists', () => {
    const preview = toPreviewItem(makePreview('prev-1', 10));
    const state = {
      ...makeInitialChannelState(channelId),
      previewMap: { [preview.senderId]: preview },
    };

    const next = channelReducer(
      state,
      {
        type: 'messageSending',
        payload: {
          channelId,
          newMessage: {
            previewId: preview.id,
            channelId,
            name: 'Alice',
            text: draftSource,
            inGame: true,
          },
          sender: { id: userId, isMaster: false },
          sendTime: Date.parse(baseTime),
          media: null,
          composeState: {
            previewId: preview.id,
            source: draftSource,
            media: null,
            whisperTo: undefined,
            focused: false,
            range: [0, 0],
            composingAt: null,
            edit: null,
            selectedCharacterPortrait: null,
          },
        },
      },
      context,
    );

    assert.ok(next.optimisticMessageMap[preview.id]);
    assert.strictEqual(next.optimisticMessageMap[preview.id]?.item.kind, 'SEND');
    const sentItem = next.optimisticMessageMap[preview.id]?.item.item;
    assert.ok(sentItem?.type === 'MESSAGE');
    assert.strictEqual(sentItem.optimisticKind, 'SEND');
    assert.strictEqual(Object.keys(next.optimisticMessageMap).length, 1);
  });

  describe('sending before the server echoed the preview', () => {
    const sending: ChatAction<'messageSending'> = {
      type: 'messageSending',
      payload: {
        channelId,
        newMessage: {
          previewId: previewId1,
          channelId,
          name: characterName,
          text: draftSource,
          inGame: true,
        },
        sender: { id: userId, isMaster: true },
        sendTime: Date.parse(baseTime),
        media: null,
        composeState: { ...makeInitialComposeState(), previewId: previewId1, source: draftSource },
      },
    };
    const fail: ChatAction<'fail'> = {
      type: 'fail',
      payload: { failTo: { type: 'SEND' }, key: previewId1 },
    };
    const base: ChannelState = {
      ...makeInitialChannelState(channelId),
      historyState: 'PARTIAL',
      messages: MessageStore.fromSortedOrThrow([makeMessageItem(makeMessage(messageId1, 7))]),
    };
    const run = (...actions: ChatActionUnion[]) =>
      actions.reduce((state, action) => channelReducer(state, action, context), base);
    const itemOf = (state: ChannelState) => state.optimisticMessageMap[previewId1]?.item.item;

    test('shows the message after the last one', () => {
      const item = itemOf(run(sending));
      assert.ok(item?.type === 'MESSAGE');
      assert.strictEqual(item.text, draftSource);
      assert.strictEqual(item.senderId, userId);
      assert.strictEqual(item.isMaster, true);
      assert.ok(item.pos > 7);
    });

    test('keeps the failed message', () => {
      const item = itemOf(run(sending, fail));
      assert.strictEqual(item?.failTo?.type, 'SEND');
    });

    test('retrying clears the failure without moving the message', () => {
      const failed = run(sending, fail);
      const retried = run(sending, fail, sending);
      assert.strictEqual(itemOf(retried)?.failTo, undefined);
      assert.strictEqual(itemOf(retried)?.pos, itemOf(failed)?.pos);
      assert.strictEqual(Object.keys(retried.optimisticMessageMap).length, 1);
    });

    test('a failed message is replaced once the server turns out to have it', () => {
      const next = run(sending, fail, {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: previewId1,
          message: makeMessage(messageId2, 8),
        },
      });
      assert.deepStrictEqual(next.optimisticMessageMap, {});
      assert.strictEqual(next.messages.length, 2);
    });
  });

  test('messageDeleted removes optimistic entry when message exists', () => {
    const message = makeMessageItem(makeMessage(messageId1, 1));
    const optimistic: OptimisticMessage = {
      ref: message,
      item: { kind: 'EDIT', optimisticPos: 1, timestamp: 1, item: message },
    };
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'PARTIAL' as const,
      messages: MessageStore.fromSortedOrThrow([message]),
      optimisticMessageMap: { [message.id]: optimistic },
    };

    const next = channelReducer(
      state,
      {
        type: 'messageDeleted',
        payload: { channelId, messageId: message.id, pos: 1 },
      },
      context,
    );

    assert.strictEqual(next.messages.length, 0);
    assert.deepStrictEqual(next.optimisticMessageMap, {});
  });

  test('messageDeleted miss keeps loaded data but advances history generation', () => {
    const message = makeMessageItem(makeMessage(messageId1, 1));
    const optimistic: OptimisticMessage = {
      ref: message,
      item: { kind: 'EDIT', optimisticPos: 1, timestamp: 1, item: message },
    };
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'PARTIAL' as const,
      messages: MessageStore.fromSortedOrThrow([message]),
      optimisticMessageMap: { [message.id]: optimistic },
    };

    const next = channelReducer(
      state,
      {
        type: 'messageDeleted',
        payload: { channelId, messageId: 'missing', pos: 99 },
      },
      context,
    );

    assert.strictEqual(next.messages.length, 1);
    assert.ok(next.optimisticMessageMap[message.id]);
    assert.strictEqual(next.historyMutationGeneration, state.historyMutationGeneration + 1);
  });

  test('olderMessagesLoaded rejects a snapshot after an unseen message is edited', () => {
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([
        makeMessageItem(makeMessage('m-boundary', 10)),
        makeMessageItem(makeMessage('m-latest', 20)),
      ]),
      historyState: 'PARTIAL' as const,
    };
    const requestedGeneration = state.historyMutationGeneration;
    const afterEdit = channelReducer(
      state,
      {
        type: 'messageEdited',
        payload: {
          channelId,
          message: makeMessage('m-unseen', 5, { rev: 1, text: 'edited' }),
          oldPos: 5,
        },
      },
      context,
    );

    const next = channelReducer(
      afterEdit,
      {
        type: 'olderMessagesLoaded',
        payload: {
          messages: [makeMessage('m-unseen', 5, { text: 'stale' })],
          before: 10,
          channelId,
          historyExhausted: true,
          historyMutationGeneration: requestedGeneration,
        },
      },
      context,
    );

    assert.strictEqual(afterEdit.historyMutationGeneration, requestedGeneration + 1);
    assert.strictEqual(next, afterEdit);
  });

  test('olderMessagesLoaded rejects a snapshot after an unseen message is deleted', () => {
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([makeMessageItem(makeMessage('m-boundary', 10))]),
      historyState: 'PARTIAL' as const,
    };
    const requestedGeneration = state.historyMutationGeneration;
    const afterDelete = channelReducer(
      state,
      {
        type: 'messageDeleted',
        payload: { channelId, messageId: 'm-unseen', pos: 5 },
      },
      context,
    );

    const next = channelReducer(
      afterDelete,
      {
        type: 'olderMessagesLoaded',
        payload: {
          messages: [makeMessage('m-unseen', 5)],
          before: 10,
          channelId,
          historyExhausted: true,
          historyMutationGeneration: requestedGeneration,
        },
      },
      context,
    );

    assert.strictEqual(afterDelete.historyMutationGeneration, requestedGeneration + 1);
    assert.strictEqual(next, afterDelete);
  });

  test('olderMessagesLoaded remains valid when a new message arrives', () => {
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([makeMessageItem(makeMessage('m-boundary', 10))]),
      historyState: 'PARTIAL' as const,
    };
    const requestedGeneration = state.historyMutationGeneration;
    const afterReceive = channelReducer(
      state,
      {
        type: 'receiveMessage',
        payload: {
          type: 'NEW_MESSAGE',
          channelId,
          previewId: null,
          message: makeMessage('m-new', 20),
        },
      },
      context,
    );

    const next = channelReducer(
      afterReceive,
      {
        type: 'olderMessagesLoaded',
        payload: {
          messages: [makeMessage('m-old', 5)],
          before: 10,
          channelId,
          historyExhausted: true,
          historyMutationGeneration: requestedGeneration,
        },
      },
      context,
    );

    assert.strictEqual(afterReceive.historyMutationGeneration, requestedGeneration);
    assert.deepStrictEqual(positions(next.messages), [5, 10, 20]);
  });

  test('olderMessagesLoaded rejects a second response for the previous boundary', () => {
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([makeMessageItem(makeMessage('m-boundary', 10))]),
      historyState: 'PARTIAL' as const,
    };
    const action: ChatAction<'olderMessagesLoaded'> = {
      type: 'olderMessagesLoaded',
      payload: {
        messages: [makeMessage('m-9', 9), makeMessage('m-8', 8)],
        before: 10,
        channelId,
        historyExhausted: false,
        historyMutationGeneration: state.historyMutationGeneration,
      },
    };

    const first = channelReducer(state, action, context);
    const second = channelReducer(first, action, context);

    assert.deepStrictEqual(positions(first.messages), [8, 9, 10]);
    assert.strictEqual(second, first);
  });

  test('olderMessagesLoaded prepends older messages only', () => {
    const existing = makeMessageItem(makeMessage('m-existing', 10));
    const payloadMessages = [makeMessage('m-newer', 12), makeMessage('m-older', 9)];
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([existing]),
      historyState: 'PARTIAL' as const,
    };

    const next = channelReducer(
      state,
      {
        type: 'olderMessagesLoaded',
        payload: {
          messages: payloadMessages,
          before: existing.pos,
          channelId,
          historyExhausted: true,
          historyMutationGeneration: state.historyMutationGeneration,
        },
      },
      context,
    );

    assert.strictEqual(L.first(next.messages.ordered)?.pos, 9);
    assert.strictEqual(L.last(next.messages.ordered)?.pos, 10);
    assert.strictEqual(next.historyState, 'FULL');
  });

  test('olderMessagesLoaded ignores a response after GC moved the boundary', () => {
    const state = {
      ...makeInitialChannelState(channelId),
      messages: MessageStore.fromSortedOrThrow([
        makeMessageItem(makeMessage('m-current-top', 120)),
        makeMessageItem(makeMessage('m-bottom', 150)),
      ]),
      historyState: 'PARTIAL' as const,
    };

    const next = channelReducer(
      state,
      {
        type: 'olderMessagesLoaded',
        payload: {
          messages: [makeMessage('m-old-49', 49), makeMessage('m-old-48', 48)],
          before: 50,
          channelId,
          historyExhausted: true,
          historyMutationGeneration: state.historyMutationGeneration,
        },
      },
      context,
    );

    assert.strictEqual(next, state);
  });

  test('olderMessagesLoaded is a no-op when history is already exhausted', () => {
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'FULL' as const,
      messages: MessageStore.fromSortedOrThrow([makeMessageItem(makeMessage('m-existing', 10))]),
    };

    const next = channelReducer(
      state,
      {
        type: 'olderMessagesLoaded',
        payload: {
          messages: [makeMessage('ignored', 5)],
          before: 10,
          channelId,
          historyExhausted: true,
          historyMutationGeneration: state.historyMutationGeneration,
        },
      },
      context,
    );

    assert.strictEqual(next, state);
  });

  test('olderMessagesLoaded with an empty non-final page keeps state unchanged', () => {
    const existing = makeMessageItem(makeMessage('m-existing', 10));
    const state = {
      ...makeInitialChannelState(channelId),
      historyState: 'PARTIAL' as const,
      messages: MessageStore.fromSortedOrThrow([existing]),
    };

    const next = channelReducer(
      state,
      {
        type: 'olderMessagesLoaded',
        payload: {
          messages: [],
          before: existing.pos,
          channelId,
          historyExhausted: false,
          historyMutationGeneration: state.historyMutationGeneration,
        },
      },
      context,
    );

    assert.strictEqual(next, state);
  });

  test('initialHistoryLoaded with an empty payload marks history initialized', () => {
    const state = makeInitialChannelState(channelId);

    const next = channelReducer(
      state,
      {
        type: 'initialHistoryLoaded',
        payload: { messages: [], channelId, historyExhausted: true },
      },
      context,
    );

    assert.strictEqual(next.messages.length, 0);
    assert.strictEqual(next.historyState, 'FULL');
  });

  describe('optimistic message indent reconciliation', () => {
    test('clears optimistic indent when the matching server rev arrives without modified change', () => {
      const original = makeMessageItem(makeMessage(messageId1, 10, { rev: 1, indent: 0 }));
      const base: ChannelState = {
        ...makeInitialChannelState(channelId),
        historyState: 'FULL',
        messages: MessageStore.fromSortedOrThrow([original]),
      };

      const withOptimistic = channelReducer(
        base,
        {
          type: 'setOptimisticMessage',
          payload: {
            ref: original,
            item: {
              kind: 'INDENT',
              targetIndent: 2,
              optimisticPos: original.pos,
              timestamp: 1000,
              item: { ...original, indent: 2, optimistic: true },
            },
          },
        },
        context,
      );
      assert.strictEqual(
        withOptimistic.optimisticMessageMap[messageId1]?.item.item.type === 'MESSAGE' &&
          withOptimistic.optimisticMessageMap[messageId1]?.item.item.indent,
        2,
      );

      const reconciled = channelReducer(
        withOptimistic,
        {
          type: 'messageEdited',
          payload: {
            channelId,
            oldPos: original.pos,
            message: makeMessage(messageId1, 10, { rev: 2, indent: 2 }),
          },
        },
        context,
      );
      assert.strictEqual(reconciled.optimisticMessageMap[messageId1], undefined);
      assert.strictEqual(reconciled.messages.get(messageId1)?.indent, 2);
      assert.strictEqual(reconciled.messages.get(messageId1)?.rev, 2);
    });

    test('preserves optimistic indent across unrelated same-message updates and honors timestamp on removal', () => {
      const original = makeMessageItem(makeMessage(messageId1, 10, { rev: 1, indent: 0 }));
      const base: ChannelState = {
        ...makeInitialChannelState(channelId),
        historyState: 'FULL',
        messages: MessageStore.fromSortedOrThrow([original]),
      };

      const withOptimistic = channelReducer(
        base,
        {
          type: 'setOptimisticMessage',
          payload: {
            ref: original,
            item: {
              kind: 'INDENT',
              targetIndent: 1,
              optimisticPos: original.pos,
              timestamp: 2000,
              item: { ...original, indent: 1, optimistic: true },
            },
          },
        },
        context,
      );

      const afterFold = channelReducer(
        withOptimistic,
        {
          type: 'messageEdited',
          payload: {
            channelId,
            oldPos: original.pos,
            message: makeMessage(messageId1, 10, { rev: 2, folded: true, indent: 0 }),
          },
        },
        context,
      );
      const pending = afterFold.optimisticMessageMap[messageId1]?.item.item;
      assert.ok(pending?.type === 'MESSAGE');
      assert.strictEqual(pending.indent, 1);
      assert.strictEqual(pending.folded, true);

      const afterStaleClear = channelReducer(
        afterFold,
        { type: 'removeOptimisticMessage', payload: { id: messageId1, timestamp: 1000 } },
        context,
      );
      assert.ok(afterStaleClear.optimisticMessageMap[messageId1]);
    });

    test('keeps remote indent when a content edit is still optimistic', () => {
      const original = makeMessageItem(makeMessage(messageId1, 10, { rev: 1, indent: 0 }));
      const base: ChannelState = {
        ...makeInitialChannelState(channelId),
        historyState: 'FULL',
        messages: MessageStore.fromSortedOrThrow([original]),
      };

      const editing = channelReducer(
        base,
        {
          type: 'messageEditing',
          payload: {
            editMessage: {
              messageId: messageId1,
              text: 'Edited locally',
              entities: [{ type: 'Text', start: 0, len: 14 }],
              isAction: false,
            },
            speaker: {
              name: characterName,
              characterId: null,
              portraitId: null,
              inGame: true,
              color: '#000000',
            },
            sendTime: 3000,
            media: null,
            composeState: makeInitialComposeState(),
          },
        },
        context,
      );

      const afterRemoteIndent = channelReducer(
        editing,
        {
          type: 'messageEdited',
          payload: {
            channelId,
            oldPos: original.pos,
            message: makeMessage(messageId1, 10, { rev: 2, indent: 3 }),
          },
        },
        context,
      );
      const pending = afterRemoteIndent.optimisticMessageMap[messageId1]?.item.item;
      assert.ok(pending?.type === 'MESSAGE');
      assert.strictEqual(pending.text, 'Edited locally');
      assert.strictEqual(pending.indent, 3);
    });

    test('pure MOVE keeps remote indent while MOVE with indent preserves target indent', () => {
      const original = makeMessageItem(makeMessage(messageId1, 10, { rev: 1, indent: 0 }));
      const base: ChannelState = {
        ...makeInitialChannelState(channelId),
        historyState: 'FULL',
        messages: MessageStore.fromSortedOrThrow([original]),
      };

      const pureMove = channelReducer(
        base,
        {
          type: 'setOptimisticMessage',
          payload: {
            ref: original,
            item: {
              kind: 'MOVE',
              optimisticPos: 25,
              timestamp: 4000,
              item: { ...original, optimistic: true },
            },
          },
        },
        context,
      );
      const afterRemoteIndent = channelReducer(
        pureMove,
        {
          type: 'messageEdited',
          payload: {
            channelId,
            oldPos: original.pos,
            message: makeMessage(messageId1, 10, { rev: 2, indent: 2 }),
          },
        },
        context,
      );
      const purePending = afterRemoteIndent.optimisticMessageMap[messageId1]?.item;
      assert.ok(purePending && purePending.item.type === 'MESSAGE');
      assert.strictEqual(purePending.optimisticPos, 25);
      assert.strictEqual(purePending.item.indent, 2);

      const moveWithIndent = channelReducer(
        base,
        {
          type: 'setOptimisticMessage',
          payload: {
            ref: original,
            item: {
              kind: 'MOVE',
              targetIndent: 3,
              optimisticPos: 25,
              timestamp: 4100,
              item: { ...original, indent: 3, optimistic: true },
            },
          },
        },
        context,
      );
      const afterFold = channelReducer(
        moveWithIndent,
        {
          type: 'messageEdited',
          payload: {
            channelId,
            oldPos: original.pos,
            message: makeMessage(messageId1, 10, { rev: 2, folded: true, indent: 0 }),
          },
        },
        context,
      );
      const combinedPending = afterFold.optimisticMessageMap[messageId1]?.item;
      assert.ok(combinedPending && combinedPending.item.type === 'MESSAGE');
      assert.strictEqual(combinedPending.item.indent, 3);
      assert.strictEqual(combinedPending.item.folded, true);
    });

    test('stale MOVE failure does not clear a newer optimistic indent or attach failTo', () => {
      const original = makeMessageItem(makeMessage(messageId1, 10, { rev: 1, indent: 0 }));
      const moved = makeMessageItem(makeMessage(messageId1, 20, { rev: 2, indent: 0 }));
      const base: ChannelState = {
        ...makeInitialChannelState(channelId),
        historyState: 'FULL',
        messages: MessageStore.fromSortedOrThrow([moved]),
      };

      const withNewerIndent = channelReducer(
        base,
        {
          type: 'setOptimisticMessage',
          payload: {
            ref: moved,
            item: {
              kind: 'INDENT',
              targetIndent: 2,
              optimisticPos: moved.pos,
              timestamp: 5000,
              item: { ...moved, indent: 2, optimistic: true },
            },
          },
        },
        context,
      );

      const afterStaleMoveFail = channelReducer(
        withNewerIndent,
        {
          type: 'fail',
          payload: {
            failTo: { type: 'MOVE' },
            key: messageId1,
            timestamp: 4000,
            baseRev: original.rev,
            basePos: [original.posP, original.posQ],
          },
        },
        context,
      );

      assert.strictEqual(afterStaleMoveFail, withNewerIndent);
      assert.strictEqual(afterStaleMoveFail.messages.get(messageId1)?.failTo, undefined);
      const pending = afterStaleMoveFail.optimisticMessageMap[messageId1]?.item.item;
      assert.ok(pending?.type === 'MESSAGE');
      assert.strictEqual(pending.indent, 2);
    });

    test('MOVE with targetIndent clears optimistic state when indent updates at the same pos or concurrently', () => {
      const original = makeMessageItem(makeMessage(messageId1, 10, { rev: 1, indent: 0 }));
      const base: ChannelState = {
        ...makeInitialChannelState(channelId),
        historyState: 'FULL',
        messages: MessageStore.fromSortedOrThrow([original]),
      };

      const moveWithIndent = channelReducer(
        base,
        {
          type: 'setOptimisticMessage',
          payload: {
            ref: original,
            item: {
              kind: 'MOVE',
              targetIndent: 2,
              optimisticPos: 25,
              timestamp: 6000,
              item: { ...original, indent: 2, optimistic: true },
            },
          },
        },
        context,
      );

      const afterSelfPosMove = channelReducer(
        moveWithIndent,
        {
          type: 'messageEdited',
          payload: {
            channelId,
            oldPos: original.pos,
            message: makeMessage(messageId1, 10, { rev: 2, indent: 2 }),
          },
        },
        context,
      );
      assert.strictEqual(afterSelfPosMove.optimisticMessageMap[messageId1], undefined);
      assert.strictEqual(afterSelfPosMove.messages.get(messageId1)?.indent, 2);

      const afterConcurrentIndent = channelReducer(
        moveWithIndent,
        {
          type: 'messageEdited',
          payload: {
            channelId,
            oldPos: original.pos,
            message: makeMessage(messageId1, 10, { rev: 2, indent: 4 }),
          },
        },
        context,
      );
      assert.strictEqual(afterConcurrentIndent.optimisticMessageMap[messageId1], undefined);
      assert.strictEqual(afterConcurrentIndent.messages.get(messageId1)?.indent, 4);
    });

    test('rapid INDENT keeps targetIndent when an intermediate indent update arrives first', () => {
      const original = makeMessageItem(makeMessage(messageId1, 10, { rev: 1, indent: 0 }));
      const base: ChannelState = {
        ...makeInitialChannelState(channelId),
        historyState: 'FULL',
        messages: MessageStore.fromSortedOrThrow([original]),
      };

      const withTarget3 = channelReducer(
        base,
        {
          type: 'setOptimisticMessage',
          payload: {
            ref: original,
            item: {
              kind: 'INDENT',
              targetIndent: 3,
              optimisticPos: original.pos,
              timestamp: 7000,
              item: { ...original, indent: 3, optimistic: true, optimisticKind: 'INDENT' },
            },
          },
        },
        context,
      );

      const afterIntermediate = channelReducer(
        withTarget3,
        {
          type: 'messageEdited',
          payload: {
            channelId,
            oldPos: original.pos,
            message: makeMessage(messageId1, 10, { rev: 2, indent: 1 }),
          },
        },
        context,
      );
      const stillPending = afterIntermediate.optimisticMessageMap[messageId1]?.item.item;
      assert.ok(stillPending?.type === 'MESSAGE');
      assert.strictEqual(stillPending.indent, 3);
      assert.strictEqual(stillPending.optimisticKind, 'INDENT');

      const afterFinal = channelReducer(
        afterIntermediate,
        {
          type: 'messageEdited',
          payload: {
            channelId,
            oldPos: original.pos,
            message: makeMessage(messageId1, 10, { rev: 3, indent: 3 }),
          },
        },
        context,
      );
      assert.strictEqual(afterFinal.optimisticMessageMap[messageId1], undefined);
      assert.strictEqual(afterFinal.messages.get(messageId1)?.indent, 3);
    });
  });
});
