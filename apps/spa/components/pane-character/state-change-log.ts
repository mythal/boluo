import { type Character, isApiError } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import { buildStateChangeNewMessage, type PendingCounterAdjustment } from './state-mutations';

export interface StateChangeLog {
  spaceId: string;
  channelId: string;
  character: Pick<Character, 'id' | 'name' | 'color' | 'scopeId'>;
  items: readonly PendingCounterAdjustment[];
}

const sendLogMessage = async (log: StateChangeLog): Promise<string> => {
  try {
    const message = await post('/messages/send', null, buildStateChangeNewMessage(log)).then(
      unwrap,
    );
    return message.id;
  } catch (cause) {
    if (isApiError(cause) && (cause.code === 'NO_PERMISSION' || cause.code === 'BAD_REQUEST')) {
      const fallbackMessage = await post(
        '/messages/send',
        null,
        buildStateChangeNewMessage({ ...log, customAttribution: true }),
      ).then(unwrap);
      return fallbackMessage.id;
    }
    throw cause;
  }
};

const deleteLogMessageBestEffort = async (spaceId: string, messageId: string): Promise<void> => {
  try {
    await post('/messages/delete', { id: messageId, spaceId }, {});
  } catch {
    // Best-effort rollback only; do not mask the underlying entry mutation error.
  }
};

const mayHaveCommitted = (cause: unknown): boolean =>
  isApiError(cause) && (cause.code === 'FETCH_FAIL' || cause.code === 'NOT_JSON');

/**
 * Sends the log message before `write`, which attaches its effects to that message.
 * `write` must cover only the entry mutation: a rejection of it deletes the log message.
 */
export const withStateChangeLog = async <T>(
  log: StateChangeLog | null,
  write: (messageId: string | null) => Promise<T>,
): Promise<T> => {
  if (log == null) return write(null);
  const messageId = await sendLogMessage(log);
  try {
    return await write(messageId);
  } catch (cause) {
    if (!mayHaveCommitted(cause)) {
      await deleteLogMessageBestEffort(log.spaceId, messageId);
    }
    throw cause;
  }
};
