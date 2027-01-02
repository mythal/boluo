import { post } from '@boluo/api-browser';
import { timeout } from '@boluo/utils/async';
import { useStore } from 'jotai';
import { useCallback } from 'react';
import { type ChatActionUnion } from '../../state/chat.actions';
import { type MessageItem } from '../../state/channel.types';
import { chatAtom } from '../../state/chat.atoms';
import { clampMessageIndent } from './messageIndent';

export const OPTIMISTIC_REQUEST_TIMEOUT_MS = 8000;
export const CLEAR_OPTIMISTIC_WITHOUT_EVENT_MS = 2000;
export const TOOLBAR_INDENT_DEBOUNCE_MS = 250;

export interface SetMessageIndentOptions {
  showOptimistic?: boolean;
  debounceMs?: number;
  onError?: () => void;
}

interface PendingIndentEntry {
  channelId: string;
  messageId: string;
  serverIndent: number;
  serverRev: number;
  desiredIndent: number;
  optimisticToken: number;
  showOptimistic: boolean;
  debounceTimer: ReturnType<typeof setTimeout> | null;
  inFlight: boolean;
  onError?: () => void;
  dispatch: (action: ChatActionUnion) => void;
}

export interface IndentCoordinatorDeps {
  sendIndent: (payload: {
    channelId: string;
    messageId: string;
    indent: number;
  }) => Promise<boolean>;
  schedule?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  cancel?: (timer: ReturnType<typeof setTimeout>) => void;
}

export interface IndentRequestRuntime {
  dispatch: (action: ChatActionUnion) => void;
  getServerMessage: (channelId: string, messageId: string) => MessageItem | undefined;
}

export const createMessageIndentCoordinator = (deps: IndentCoordinatorDeps) => {
  const {
    sendIndent,
    schedule = (fn, ms) => setTimeout(fn, ms),
    cancel = (timer) => clearTimeout(timer),
  } = deps;

  const pending = new Map<string, PendingIndentEntry>();
  let lastToken = 0;

  const nextToken = (): number => {
    lastToken = Math.max(Date.now(), lastToken + 1);
    return lastToken;
  };

  const clearDebounce = (entry: PendingIndentEntry) => {
    if (entry.debounceTimer != null) {
      cancel(entry.debounceTimer);
      entry.debounceTimer = null;
    }
  };

  const clearOptimistic = (entry: PendingIndentEntry, token = entry.optimisticToken) => {
    if (!entry.showOptimistic) return;
    entry.dispatch({
      type: 'removeOptimisticMessage',
      payload: { id: entry.messageId, timestamp: token },
    });
  };

  const flush = async (entry: PendingIndentEntry): Promise<boolean> => {
    clearDebounce(entry);
    if (entry.inFlight) return true;
    if (entry.desiredIndent === entry.serverIndent) {
      pending.delete(entry.messageId);
      clearOptimistic(entry);
      return true;
    }

    entry.inFlight = true;
    const sentIndent = entry.desiredIndent;
    const sentToken = entry.optimisticToken;
    const ok = await sendIndent({
      channelId: entry.channelId,
      messageId: entry.messageId,
      indent: sentIndent,
    });
    entry.inFlight = false;

    if (pending.get(entry.messageId) !== entry) {
      return ok;
    }

    if (!ok) {
      if (entry.optimisticToken !== sentToken && entry.desiredIndent !== entry.serverIndent) {
        return flush(entry);
      }
      pending.delete(entry.messageId);
      clearOptimistic(entry);
      entry.onError?.();
      return false;
    }

    entry.serverIndent = sentIndent;
    if (entry.desiredIndent !== sentIndent) {
      return flush(entry);
    }

    pending.delete(entry.messageId);
    if (entry.showOptimistic) {
      schedule(() => clearOptimistic(entry), CLEAR_OPTIMISTIC_WITHOUT_EVENT_MS);
    }
    return true;
  };

  return (
    message: MessageItem,
    nextIndent: number,
    runtime: IndentRequestRuntime,
    options: SetMessageIndentOptions = {},
  ): Promise<boolean> => {
    const clamped = clampMessageIndent(nextIndent);
    const { showOptimistic = true, debounceMs = 0, onError } = options;
    const serverMessage = runtime.getServerMessage(message.channelId, message.id) ?? message;
    const serverIndent = clampMessageIndent(serverMessage.indent);
    const serverRev = serverMessage.rev ?? 0;
    const currentVisibleIndent = clampMessageIndent(message.indent);

    let entry = pending.get(message.id);
    if (entry == null) {
      if (clamped === serverIndent && clamped === currentVisibleIndent) {
        return Promise.resolve(true);
      }
      entry = {
        channelId: message.channelId,
        messageId: message.id,
        serverIndent: currentVisibleIndent,
        serverRev,
        desiredIndent: clamped,
        optimisticToken: nextToken(),
        showOptimistic,
        debounceTimer: null,
        inFlight: false,
        onError,
        dispatch: runtime.dispatch,
      };
      pending.set(message.id, entry);
    } else {
      entry.dispatch = runtime.dispatch;
      entry.onError = onError;
      entry.showOptimistic = entry.showOptimistic || showOptimistic;
      // The update event can arrive after the response, leaving the stored message outdated.
      if (!entry.inFlight && serverRev > entry.serverRev) {
        entry.serverIndent = serverIndent;
        entry.serverRev = serverRev;
      }
      if (clamped === entry.desiredIndent) {
        if (debounceMs <= 0 && !entry.inFlight && entry.debounceTimer != null) {
          return flush(entry);
        }
        return Promise.resolve(true);
      }
      const previousToken = entry.optimisticToken;
      entry.desiredIndent = clamped;
      entry.optimisticToken = nextToken();

      if (!entry.inFlight && clamped === entry.serverIndent) {
        clearDebounce(entry);
        pending.delete(message.id);
        clearOptimistic(entry, previousToken);
        return Promise.resolve(true);
      }
    }

    if (entry.showOptimistic) {
      const optimisticItem: MessageItem = {
        ...serverMessage,
        indent: clamped,
        optimistic: true,
        optimisticKind: 'INDENT',
      };
      runtime.dispatch({
        type: 'setOptimisticMessage',
        payload: {
          ref: serverMessage,
          item: {
            kind: 'INDENT',
            targetIndent: clamped,
            optimisticPos: serverMessage.pos,
            timestamp: entry.optimisticToken,
            item: optimisticItem,
          },
        },
      });
    }

    if (entry.inFlight) {
      return Promise.resolve(true);
    }

    clearDebounce(entry);
    if (debounceMs <= 0) {
      return flush(entry);
    }

    const scheduledEntry = entry;
    scheduledEntry.debounceTimer = schedule(() => {
      void flush(scheduledEntry);
    }, debounceMs);
    return Promise.resolve(true);
  };
};

// Outside the component, so a debounced change is still sent after the toolbar unmounts.
const defaultIndentCoordinator = createMessageIndentCoordinator({
  sendIndent: async (payload) => {
    const result = await Promise.race([
      post('/messages/set_indent', null, payload),
      timeout(OPTIMISTIC_REQUEST_TIMEOUT_MS),
    ]);
    return result !== 'TIMEOUT' && !result.isErr;
  },
});

export const useSetMessageIndent = () => {
  const store = useStore();

  return useCallback(
    (
      message: MessageItem,
      nextIndent: number,
      options: SetMessageIndentOptions = {},
    ): Promise<boolean> => {
      return defaultIndentCoordinator(
        message,
        nextIndent,
        {
          dispatch: (action) => store.set(chatAtom, action),
          getServerMessage: (channelId, messageId) =>
            store.get(chatAtom).channels[channelId]?.messages.get(messageId),
        },
        options,
      );
    },
    [store],
  );
};
