import type {
  ConnectionError,
  EditMessage,
  UpdateBody,
  Message,
  NewMessage,
  Preview,
  PreviewDiff,
  Update,
  SpaceWithRelated,
} from '@boluo/api';
import { type Empty } from '@boluo/types';
import { type MakeAction } from './actions';
import { type FailTo } from './channel.types';
import { type OptimisticMessage } from './channel.reducer';
import { type ComposeState } from './compose.reducer';
import type { ChatEffect } from './chat.types';

export type ClientConnectionError = ConnectionError | 'NETWORK_ERROR';

export interface MessageSpeakerPresentation {
  name: string;
  characterId: string | null;
  portraitId: string | null;
  inGame: boolean;
  color: string;
}

export type ChatActionMap = {
  receiveMessage: UpdateBody & { type: 'NEW_MESSAGE' };
  messageSending: {
    channelId: string;
    newMessage: NewMessage;
    sender: { id: string; isMaster: boolean };
    sendTime: number;
    media: File | null;
    composeState: ComposeState;
  };
  messageEditing: {
    editMessage: EditMessage;
    speaker: MessageSpeakerPresentation;
    sendTime: number;
    media: File | null;
    composeState: ComposeState;
  };
  setOptimisticMessage: OptimisticMessage;
  removeOptimisticMessage: { id: string; timestamp?: number };
  fail: {
    failTo: FailTo;
    key: string;
    timestamp?: number;
    baseRev?: number;
    basePos?: [number, number];
  };
  initialized: { at: number };
  enterSpace: { spaceId: string };
  spaceUpdated: SpaceWithRelated;
  initialHistoryLoaded: {
    messages: Message[];
    channelId: string;
    historyExhausted: boolean;
  };
  olderMessagesLoaded: {
    messages: Message[];
    before: number;
    channelId: string;
    historyExhausted: boolean;
    historyMutationGeneration: number;
  };
  initialHistoryLoadStarted: { channelId: string };
  initialHistoryLoadFailed: { channelId: string };
  messageEdited: { message: Message; channelId: string; oldPos: number };
  connected: { connection: WebSocket; mailboxId: string };
  connecting: { mailboxId: string };
  reconnectCountdownTick: { immediately?: boolean };
  connectionClosed: { mailboxId: string; random: number };
  retryConnection: { mailboxId: string };
  connectionError: {
    mailboxId: string;
    code: ClientConnectionError;
    timestamp: number;
    reason?: string;
    span?: string;
  };
  debugCloseConnection: { countdown: number };
  reachBottom: { channelId: string };
  setComposeSource: { channelId: string; source: string };
  messagePreview: { channelId: string; preview: Preview; timestamp: number };
  messagePreviewDiff: { channelId: string; diff: PreviewDiff; timestamp: number };
  messageDeleted: { channelId: string; messageId: string; pos: number };
  channelDeleted: { channelId: string };
  resetGc: { channelId: string; pos: number };
  runGc: { channelId: string; lowerPos: number };
  update: Update;
  resetChatState: Empty;
  effectsHandled: { effectIds: string[] };
};

export type ChatActionUnion = MakeAction<ChatActionMap, keyof ChatActionMap>;

export type ChatAction<T extends keyof ChatActionMap> = MakeAction<ChatActionMap, T>;

export const toChatAction = (update: Update): ChatActionUnion | null | undefined => {
  switch (update.body.type) {
    case 'NEW_MESSAGE':
      return { type: 'receiveMessage', payload: update.body };
    case 'INITIALIZED':
      return { type: 'initialized', payload: { at: update.id.timestamp } };
    case 'SPACE_UPDATED':
      return { type: 'spaceUpdated', payload: update.body.spaceWithRelated };
    case 'MESSAGE_EDITED':
      return { type: 'messageEdited', payload: update.body };
    case 'MESSAGE_DELETED':
      return { type: 'messageDeleted', payload: update.body };
    case 'MESSAGE_PREVIEW':
      return {
        type: 'messagePreview',
        payload: { ...update.body, timestamp: update.id.timestamp },
      };
    case 'DIFF':
      return {
        type: 'messagePreviewDiff',
        payload: { ...update.body, timestamp: update.id.timestamp },
      };
    case 'CHANNEL_DELETED':
      return { type: 'channelDeleted', payload: update.body };
    case 'ERROR':
      return {
        type: 'connectionError',
        payload: {
          mailboxId: update.mailbox,
          code: update.body.code,
          reason: update.body.reason,
          timestamp: update.id.timestamp,
          span: update.body.span,
        },
      };
    case 'CHANNEL_EDITED':
    case 'CHANNEL_INVALIDATED':
    case 'SPACE_INVALIDATED':
    case 'MEMBERS':
    case 'STATUS_MAP':
    case 'APP_INFO':
    case 'ENTRY_CHANGED':
    case 'CHARACTER_CHANGED':
    case 'DOCUMENT_CHANGED':
    case 'DOCUMENT_UPDATED':
    case 'APP_UPDATED':
      return null;
  }
};

type MessageMutationAction = ChatAction<'messageEdited'> | ChatAction<'messageDeleted'>;

export const extractMessageMutationAction = (
  action: ChatActionUnion,
): MessageMutationAction | null => {
  const normalizedAction = action.type === 'update' ? toChatAction(action.payload) : action;
  return normalizedAction?.type === 'messageEdited' || normalizedAction?.type === 'messageDeleted'
    ? normalizedAction
    : null;
};
