import type { Message } from '@boluo/api';
import type { MessageItem } from './channel.types';

export const toMessageItem = (message: Message): MessageItem => ({
  ...message,
  type: 'MESSAGE',
  key: message.id,
});

export const isUnsentMessage = (message: MessageItem): boolean =>
  message.optimisticKind === 'SEND' || message.failTo?.type === 'SEND';
