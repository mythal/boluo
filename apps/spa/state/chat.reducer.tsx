import type { EventId } from '@boluo/api';
import type { Reducer } from 'react';
import { eventIdCompare } from '@boluo/sort';
import type { ChannelState } from './channel.reducer';
import { channelReducer, keepUnsentMessages, makeInitialChannelState } from './channel.reducer';
import { type ChatAction, type ChatActionUnion, toChatAction } from './chat.actions';
import type { ConnectionState } from './connection.reducer';
import { connectionReducer, initialConnectionState } from './connection.reducer';
import type { ChatEffect } from './chat.types';
import { createEffectId, mergeEffects } from './chat.effects';

export interface ChatReducerContext {
  spaceId: string;
  /** In server time, like the times of messages. */
  initializedAt: number | null;
  /** Changes when switching spaces or resetting chat state, but not on reconnect. */
  sessionGeneration: number;
}

export interface ChatSpaceState {
  connection: ConnectionState;
  channels: Record<string, ChannelState>;
  context: ChatReducerContext;
  cursor: EventId;
  /**
   * A timestamp is used to trigger the responsive system to check
   * if an event has occurred that is worth notifying the user about.
   */
  notifyTimestamp: number;
  effects: ChatEffect[];
}

export const zeroEventId: EventId = { timestamp: 0, seq: 0, node: 0 };

export const initialChatState: ChatSpaceState = {
  connection: {
    type: 'CLOSED',
    retry: 0,
    countdown: 0,
    recoveringFromError: null,
  },
  channels: {},
  context: {
    spaceId: '',
    initializedAt: null,
    sessionGeneration: 0,
  },
  cursor: zeroEventId,
  notifyTimestamp: 0,
  effects: [],
};

export const makeChatState = (spaceId: string, sessionGeneration: number): ChatSpaceState => ({
  channels: {},
  connection: initialConnectionState,
  context: {
    spaceId,
    initializedAt: null,
    sessionGeneration,
  },
  cursor: zeroEventId,
  notifyTimestamp: 0,
  effects: [],
});

const channelsReducer = (
  channels: ChatSpaceState['channels'],
  action: ChatActionUnion,
  context: ChatReducerContext,
): [ChatSpaceState['channels'], ChatEffect[]] => {
  if ('channelId' in action.payload) {
    const { channelId } = action.payload;
    if (
      (action.type === 'messagePreviewDiff' || action.type === 'runGc') &&
      !Object.prototype.hasOwnProperty.call(channels, channelId)
    ) {
      return [channels, []];
    }
    const channelState = channelReducer(
      channels[channelId] ?? makeInitialChannelState(channelId),
      action,
      context,
    );
    return [{ ...channels, [channelId]: channelState }, []];
  } else {
    const nextChannels: ChatSpaceState['channels'] = {};
    for (const channelState of Object.values(channels)) {
      nextChannels[channelState.id] = channelReducer(channelState, action, context);
    }
    return [nextChannels, []];
  }
};

const handleSpaceUpdated = (
  state: ChatSpaceState,
  { payload: spaceWithRelated }: ChatAction<'spaceUpdated'>,
): ChatSpaceState => {
  const spaceId = spaceWithRelated.space.id;
  if (state.context.spaceId !== spaceId) {
    state = makeChatState(spaceId, state.context.sessionGeneration + 1);
  }
  const channels = { ...state.channels };
  // The payload lists every channel in the space, so anything else is deleted.
  const channelIds = new Set(spaceWithRelated.channels.map((channel) => channel.id));
  for (const channelId of Object.keys(channels)) {
    if (!channelIds.has(channelId)) {
      delete channels[channelId];
    }
  }
  for (const channel of spaceWithRelated.channels) {
    if (channel.id in channels) {
      continue;
    }
    const newChannelState = makeInitialChannelState(channel.id);
    channels[channel.id] = newChannelState;
  }
  return { ...state, channels };
};

const handleChannelDeleted = (
  state: ChatSpaceState,
  { payload: { channelId } }: ChatAction<'channelDeleted'>,
): ChatSpaceState => {
  const { channels } = state;
  const nextChannels = { ...channels };
  delete nextChannels[channelId];
  return { ...state, channels: nextChannels };
};

const handleUpdate = (
  state: ChatSpaceState,
  { payload: update }: ChatAction<'update'>,
): ChatSpaceState => {
  let nextCursor = state.cursor;
  const shouldAdvanceCursor = update.live == null || update.live === 'P';
  if (shouldAdvanceCursor) {
    if (eventIdCompare(update.id, state.cursor) <= 0) {
      return state;
    }
    nextCursor = update.id;
  }
  const updateEffects: ChatEffect[] | null | undefined = (() => {
    switch (update.body.type) {
      case 'CHANNEL_DELETED':
        return [
          {
            type: 'CHANNEL_CHANGED',
            id: createEffectId(),
            spaceId: update.mailbox,
            channelId: update.body.channelId,
            channel: null,
            dedupeKey: `channel:${update.mailbox}:${update.body.channelId}`,
          },
        ];
      case 'CHANNEL_EDITED':
        return [
          {
            type: 'CHANNEL_CHANGED',
            id: createEffectId(),
            spaceId: update.mailbox,
            channelId: update.body.channelId,
            channel: update.body.channel,
            dedupeKey: `channel:${update.mailbox}:${update.body.channelId}`,
          },
        ];
      case 'CHANNEL_INVALIDATED':
        return [
          {
            type: 'CHANNEL_INVALIDATED',
            id: createEffectId(),
            spaceId: update.mailbox,
            channelId: update.body.channelId,
            dedupeKey: `channel-invalidation:${update.mailbox}:${update.body.channelId}`,
          },
        ];
      case 'SPACE_UPDATED': {
        const { space, members } = update.body.spaceWithRelated;
        return [
          {
            type: 'SPACE_CHANGED',
            id: createEffectId(),
            spaceId: space.id,
            space,
            members,
            dedupeKey: `space:${space.id}`,
          },
        ];
      }
      case 'SPACE_INVALIDATED':
        return [
          {
            type: 'SPACE_INVALIDATED',
            id: createEffectId(),
            spaceId: update.body.spaceId,
            dedupeKey: `space-invalidation:${update.body.spaceId}`,
          },
        ];
      case 'MEMBERS':
        return [
          {
            type: 'MEMBERS_UPDATED',
            id: createEffectId(),
            spaceId: update.mailbox,
            channelId: update.body.channelId,
            members: update.body.members,
            dedupeKey: `members:${update.body.channelId}`,
          },
        ];
      case 'STATUS_MAP':
        return [
          {
            type: 'STATUS_UPDATED',
            id: createEffectId(),
            spaceId: update.body.spaceId,
            statusMap: update.body.statusMap,
            dedupeKey: `status:${update.body.spaceId}`,
          },
        ];
      case 'CHARACTER_CHANGED':
        return [
          {
            type: 'CHARACTER_CHANGED',
            id: createEffectId(),
            spaceId: update.mailbox,
            characterId: update.body.characterId,
            dedupeKey: `character:${update.mailbox}:${update.body.characterId}`,
          },
        ];
      case 'ENTRY_CHANGED':
        return [
          {
            type: 'ENTRY_CHANGED',
            id: createEffectId(),
            spaceId: update.mailbox,
            scopeId: update.body.scopeId,
            entryId: update.body.entryId,
            dedupeKey: `entry:${update.mailbox}:${update.body.scopeId}:${update.body.entryId}`,
          },
        ];
      // The server replays no changes of documents from before the connection.
      case 'INITIALIZED':
      case 'DOCUMENT_CHANGED':
        return [
          {
            type: 'DOCUMENT_CHANGED',
            id: createEffectId(),
            spaceId: update.mailbox,
            dedupeKey: `documents:${update.mailbox}`,
          },
        ];
      case 'DOCUMENT_UPDATED':
        return [
          {
            type: 'DOCUMENT_PREVIEW_INVALIDATED',
            id: createEffectId(),
            spaceId: update.mailbox,
            documentId: update.body.documentId,
            dedupeKey: `document-preview:${update.mailbox}:${update.body.documentId}`,
          },
        ];
      case 'ERROR':
      case 'NEW_MESSAGE':
      case 'MESSAGE_DELETED':
      case 'MESSAGE_EDITED':
      case 'MESSAGE_PREVIEW':
      case 'DIFF':
      case 'APP_INFO':
      case 'APP_UPDATED':
        return [];
    }
  })();
  const chatAction = toChatAction(update);
  if (chatAction == null) {
    const nextState = shouldAdvanceCursor ? { ...state, cursor: nextCursor } : state;
    return updateEffects == null || updateEffects.length === 0
      ? nextState
      : { ...nextState, effects: mergeEffects(nextState.effects, updateEffects) };
  }
  const nextState = chatReducer(state, chatAction);
  return {
    ...nextState,
    cursor: nextCursor,
    effects:
      updateEffects == null || updateEffects.length === 0
        ? nextState.effects
        : mergeEffects(nextState.effects, updateEffects),
  };
};

export const chatReducer: Reducer<ChatSpaceState, ChatActionUnion> = (
  state: ChatSpaceState,
  action: ChatActionUnion,
): ChatSpaceState => {
  const { context } = state;
  if (
    action.type === 'resetChatState' ||
    // When the client sleeps for too long, the server may have discarded
    // cached events. In this case, we need to reset the chat state.
    (action.type === 'connectionError' &&
      action.payload.code === 'CURSOR_TOO_OLD' &&
      action.payload.mailboxId === context.spaceId)
  ) {
    const effects: ChatEffect[] = [];
    if (state.connection.type === 'CONNECTED') {
      effects.push({
        type: 'CLOSE_CONNECTION',
        id: createEffectId(),
        connection: state.connection.connection,
        reason: 'CHAT_STATE_RESET',
      });
    }
    const nextState = {
      ...makeChatState(context.spaceId, context.sessionGeneration + 1),
      channels: Object.fromEntries(
        Object.values(state.channels)
          .map(keepUnsentMessages)
          .filter((channel) => Object.keys(channel.optimisticMessageMap).length > 0)
          .map((channel) => [channel.id, channel]),
      ),
    };
    return effects.length === 0
      ? nextState
      : { ...nextState, effects: mergeEffects(nextState.effects, effects) };
  }
  switch (action.type) {
    case 'update':
      return handleUpdate(state, action);
    case 'effectsHandled': {
      if (state.effects.length === 0) return state;
      const handled = new Set(action.payload.effectIds);
      const remaining = state.effects.filter((effect) => !handled.has(effect.id));
      if (remaining.length === state.effects.length) return state;
      return { ...state, effects: remaining };
    }
    case 'spaceUpdated':
      return handleSpaceUpdated(state, action);
    case 'enterSpace':
      return state.context.spaceId === action.payload.spaceId
        ? state
        : makeChatState(action.payload.spaceId, context.sessionGeneration + 1);
    case 'channelDeleted':
      return handleChannelDeleted(state, action);
    case 'initialized':
      if (context.initializedAt !== null) return state;
      return { ...state, context: { ...context, initializedAt: action.payload.at } };
  }

  const { channels, connection, ...rest } = state;
  let { notifyTimestamp } = state;
  if (action.type === 'receiveMessage') {
    const created = Date.parse(action.payload.message.created);
    if (!Number.isNaN(created)) {
      notifyTimestamp = Math.max(notifyTimestamp, created);
    }
  }

  const [connectionState, connectionEffects] = connectionReducer(connection, action, context);
  const [channelsState, channelEffects] = channelsReducer(channels, action, context);
  const effects =
    connectionEffects.length === 0 && channelEffects.length === 0
      ? state.effects
      : mergeEffects(state.effects, [...connectionEffects, ...channelEffects]);

  return {
    connection: connectionState,
    channels: channelsState,
    ...rest,
    notifyTimestamp,
    effects,
  };
};
