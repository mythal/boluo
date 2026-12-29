import type { Message } from '@boluo/api';

/** Senders cannot read their own whisper unless they are among its recipients. */
export const canReadWhisper = (
  message: Pick<Message, 'whisperToUsers' | 'whisperExcludesMaster'>,
  reader: { userId: string; isMaster: boolean },
): boolean =>
  message.whisperToUsers == null ||
  message.whisperToUsers.includes(reader.userId) ||
  (reader.isMaster && !message.whisperExcludesMaster);
