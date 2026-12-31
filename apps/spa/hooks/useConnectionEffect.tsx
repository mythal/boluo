import { type MakeToken, type EventId, type UpdateEncoding } from '@boluo/api';
import { isServerUpdate } from '@boluo/api/events';
import { publishOwnPreviewAcknowledgement } from '@boluo/api/preview/ack';
import { closeWebSocketNormally } from '@boluo/api/websocket/close';
import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { useAtomValue, useSetAtom, useStore } from 'jotai';
import { useEffect, useRef } from 'react';
import { useIntl } from 'react-intl';
import { isUuid } from '@boluo/utils/id';
import { PING, PONG } from '../const';
import { chatAtom, type ChatDispatch, connectionStateAtom } from '../state/chat.atoms';
import { zeroEventId } from '../state/chat.reducer';
import { type ConnectionState } from '../state/connection.reducer';
import { apiUrlAtom, get, getDefaultBaseUrl } from '@boluo/api-browser';
import { sleep, timeout } from '@boluo/utils/async';
import { useLogout } from '@boluo/hooks/useLogout';
import { type ClientConnectionError } from '../state/chat.actions';
import { recordError, recordWarn } from '../error';
import {
  checkLiveness,
  LIVENESS_CHECK_INTERVAL_MS,
  messageReceived,
  networkChanged,
} from './connection-liveness';
import {
  documentSessionHost,
  endDocumentSessions,
  isDocumentEvent,
} from '../documents/session-host';
import { clearAwarenessAtom, receiveAwarenessAtom } from '../awareness/store';

type Store = ReturnType<typeof useStore>;

/**
 * The last time the connection showed signs of life (any incoming message;
 * the server heartbeats every 8 seconds). Used to decide whether resuming
 * from the cursor is safe after a reconnect.
 */
let lastAliveAt = Date.now();

/**
 * The server evicts a mailbox only after two hours without updates, so a
 * client alive within that window cannot have missed events to eviction,
 * and trimmed-cache loss is signaled by CURSOR_TOO_OLD. Beyond the window
 * resuming is not provably safe; reset instead. (Silent loss across server
 * restarts is not covered and would need a startup identity signal.)
 */
const RESUME_GAP_LIMIT_MS = 90 * 60 * 1000;

const UNAUTHENTICATED = 'UNAUTHENTICATED';
const NETWORK_ERROR = 'NETWORK_ERROR';
const UNEXPECTED = 'UNEXPECTED';

const TOKEN_VALIDITY_MS = 60_000;
const TOKEN_EXPIRY_SAFETY_MS = 5_000;
const MAX_TOKEN_AGE_MS = TOKEN_VALIDITY_MS - TOKEN_EXPIRY_SAFETY_MS;

const SLEEP_MS = [0, 32, 64, 126, 256, 256, 512, 1024, 512];
const MAX_ATTEMPTS = 11;
const NETWORK_ERROR_RETRY_MS = 30_000;

const supportsDecompressionFormat = (format: string): boolean => {
  if (typeof DecompressionStream !== 'function') return false;
  try {
    new DecompressionStream(format as ConstructorParameters<typeof DecompressionStream>[0]);
    return true;
  } catch {
    return false;
  }
};

const detectUpdateEncoding = (): UpdateEncoding => {
  if (supportsDecompressionFormat('brotli')) return 'brotli';
  if (supportsDecompressionFormat('gzip')) return 'gzip';
  return 'plain';
};

const parseAndDispatchUpdate = (
  raw: string,
  connection: WebSocket,
  mailboxId: string,
  userId: string | null,
  dispatch: ChatDispatch,
  store: Store,
): void => {
  let update: unknown;
  try {
    update = JSON.parse(raw);
  } catch (error) {
    recordWarn('Failed to parse incoming WebSocket message', {
      error,
      mailboxId,
      messageLength: raw.length,
    });
    return;
  }
  if (!isServerUpdate(update)) {
    recordWarn('Received invalid WebSocket update', { mailboxId });
    return;
  }
  if (update.body.type === 'AWARENESS' || update.body.type === 'AWARENESS_GONE') {
    store.set(receiveAwarenessAtom, update.body);
    return;
  }
  if (isDocumentEvent(update.body)) documentSessionHost()?.receive(mailboxId, update.body);
  publishOwnPreviewAcknowledgement(update, userId, connection);
  dispatch({ type: 'update', payload: update });
};

const decompressCachedUpdates = async (
  compressed: ArrayBuffer,
  encoding: Exclude<UpdateEncoding, 'plain'>,
  mailboxId: string,
): Promise<string[] | null> => {
  const format = encoding === 'brotli' ? 'brotli' : 'gzip';
  try {
    const stream = new DecompressionStream(
      format as ConstructorParameters<typeof DecompressionStream>[0],
    );
    // Start consuming readable side first to avoid backpressure deadlock on large chunks.
    const textPromise = new Response(stream.readable).text();
    const writer = stream.writable.getWriter();
    await writer.write(new Uint8Array(compressed));
    await writer.close();
    const decompressedText = await textPromise;
    if (decompressedText === '') return [];
    return decompressedText.split('\n').filter((x) => x !== '');
  } catch (error) {
    recordWarn('Failed to decompress cached WebSocket updates', { error, format, mailboxId });
    return null;
  }
};

const handleIncomingMessage = async (
  connection: WebSocket,
  message: MessageEvent<unknown>,
  mailboxId: string,
  userId: string | null,
  dispatch: ChatDispatch,
  store: Store,
  encoding: UpdateEncoding,
): Promise<void> => {
  const raw = message.data;
  if (raw === PING) {
    connection.send(PONG);
    return;
  } else if (raw === PONG) {
    return;
  }
  if (typeof raw === 'string') {
    parseAndDispatchUpdate(raw, connection, mailboxId, userId, dispatch, store);
    return;
  }
  if (raw instanceof ArrayBuffer || raw instanceof Blob) {
    if (encoding === 'plain') {
      recordWarn('Received binary WebSocket message while using plain encoding', { mailboxId });
      return;
    }
    const compressed = raw instanceof ArrayBuffer ? raw : await raw.arrayBuffer();
    const updates = await decompressCachedUpdates(compressed, encoding, mailboxId);
    if (updates == null) return;
    for (const update of updates) {
      parseAndDispatchUpdate(update, connection, mailboxId, userId, dispatch, store);
    }
    return;
  }
  recordWarn('Received unsupported WebSocket message', {
    dataType: typeof raw,
    mailboxId,
  });
};

const getToken = async (
  makeToken: MakeToken,
  apiEndpoint: string,
  isDisposed: () => boolean,
): Promise<{ token: string; issuedAt: number } | ClientConnectionError | null> => {
  let errorCode: ClientConnectionError | null = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const sleepMs = SLEEP_MS[Math.min(attempt, SLEEP_MS.length - 1)]!;
    if (sleepMs > 0) {
      await sleep(sleepMs);
    }
    if (isDisposed()) return null;
    const tokenResult = await get('/updates/token', makeToken, { apiUrl: apiEndpoint });
    if (isDisposed()) return null;
    if (tokenResult.isOk) {
      return { token: tokenResult.some.token, issuedAt: tokenResult.some.issuedAt };
    }
    const err = tokenResult.err;
    if (err.code === 'UNAUTHENTICATED') {
      errorCode = UNAUTHENTICATED;
      continue;
    } else if (err.code === 'NO_PERMISSION') {
      errorCode = 'NO_PERMISSION';
      break;
    } else if (err.code === 'FETCH_FAIL') {
      errorCode = NETWORK_ERROR;
      continue;
    } else {
      recordError('Unexpected error when getting event token', { error: err });
      errorCode = 'UNEXPECTED';
      break;
    }
  }
  return errorCode ?? 'UNEXPECTED';
};

const buildWebsocket = (
  baseUrl: string,
  id: string,
  userId: string | null,
  token: string,
  encoding: UpdateEncoding,
  cursor?: EventId,
): WebSocket => {
  const paramsObject: Record<string, string> = { mailbox: id };
  paramsObject.token = token;
  if (cursor) {
    paramsObject.after = cursor.timestamp.toString();
    paramsObject.node = cursor.node.toString();
    paramsObject.seq = cursor.seq.toString();
  }
  paramsObject.encoding = encoding;
  if (userId != null) paramsObject.userId = userId;
  const params = new URLSearchParams(paramsObject);
  const url = `${baseUrl}/updates/connect?${params.toString()}`;
  const socket = new WebSocket(url);
  socket.binaryType = 'arraybuffer';
  return socket;
};

const watchLiveness = (connection: WebSocket, onLost: () => void): (() => void) => {
  let liveness = messageReceived(Date.now());
  const handleMessage = () => {
    lastAliveAt = Date.now();
    liveness = messageReceived(lastAliveAt);
  };
  const handleNetworkChange = () => {
    liveness = networkChanged(liveness, Date.now());
  };
  const timer = window.setInterval(() => {
    const checked = checkLiveness(liveness, Date.now());
    if (checked !== 'lost') {
      liveness = checked;
      return;
    }
    stop();
    onLost();
  }, LIVENESS_CHECK_INTERVAL_MS);
  const stop = () => {
    window.clearInterval(timer);
    connection.removeEventListener('message', handleMessage);
    window.removeEventListener('offline', handleNetworkChange);
    window.removeEventListener('online', handleNetworkChange);
  };
  connection.addEventListener('message', handleMessage);
  window.addEventListener('offline', handleNetworkChange);
  window.addEventListener('online', handleNetworkChange);
  return stop;
};

const TOKEN_SPAN = 'CLIENT';

const connect = async (
  apiEndpoint: string,
  mailboxId: string,
  userId: string | null,
  connectionState: ConnectionState,
  cursor: EventId,
  dispatch: ChatDispatch,
  store: Store,
  isDisposed: () => boolean,
): Promise<WebSocket | null> => {
  if (isDisposed()) return null;
  if (!isUuid(mailboxId)) return null;
  if (connectionState.type !== 'CLOSED') return null;
  if (connectionState.countdown > 0) {
    setTimeout(() => {
      if (!isDisposed()) dispatch({ type: 'reconnectCountdownTick', payload: {} });
    }, 1000);
    return null;
  }
  let resumeCursor = cursor;
  if (cursor.timestamp > 0 && Date.now() - lastAliveAt > RESUME_GAP_LIMIT_MS) {
    dispatch({ type: 'resetChatState', payload: {} });
    resumeCursor = zeroEventId;
  }
  dispatch({ type: 'connecting', payload: { mailboxId } });
  const tokenResult = await getToken({ spaceId: mailboxId, userId }, apiEndpoint, isDisposed);
  if (isDisposed() || tokenResult === null) return null;
  if (typeof tokenResult === 'string') {
    let code = tokenResult;
    if (code === UNAUTHENTICATED && userId !== null) {
      const session = await Promise.race([
        get('/users/query_self', null, { apiUrl: `${getDefaultBaseUrl()}/api` }),
        timeout(3000),
      ]);
      if (isDisposed()) return null;
      if (session === 'TIMEOUT' || session.isErr || session.some !== null) {
        code = NETWORK_ERROR;
      }
    }
    dispatch({
      type: 'connectionError',
      payload: { mailboxId, code, span: TOKEN_SPAN, timestamp: Date.now() },
    });
    return null;
  }

  const tokenAgeMs = Math.max(0, Date.now() - tokenResult.issuedAt);
  if (tokenAgeMs > MAX_TOKEN_AGE_MS) {
    dispatch({
      type: 'connectionError',
      payload: { mailboxId, code: 'INVALID_TOKEN', span: TOKEN_SPAN, timestamp: Date.now() },
    });
    return null;
  }
  const encoding = detectUpdateEncoding();
  const newConnection = buildWebsocket(
    apiEndpoint.replace(/^http/, 'ws'),
    mailboxId,
    userId,
    tokenResult.token,
    encoding,
    resumeCursor,
  );
  const isReplaced = (): boolean => {
    const current = store.get(connectionStateAtom);
    return current.type === 'CONNECTED' && current.connection !== newConnection;
  };
  const handleClosed = () => {
    if (isReplaced()) return;
    if (!isDisposed()) store.set(clearAwarenessAtom);
    dispatch({ type: 'connectionClosed', payload: { mailboxId, random: Math.random() } });
  };
  let stopWatching: (() => void) | undefined;
  newConnection.onopen = (_) => {
    if (isDisposed()) return;
    console.info(`connection established for ${mailboxId}`);
    lastAliveAt = Date.now();
    store.set(clearAwarenessAtom);
    dispatch({ type: 'connected', payload: { connection: newConnection, mailboxId } });
    stopWatching = watchLiveness(newConnection, () => {
      const current = store.get(connectionStateAtom);
      if (current.type !== 'CONNECTED' || current.connection !== newConnection) return;
      console.info(`connection lost for ${mailboxId}`);
      // Without a network, the close event may take minutes.
      newConnection.onclose = null;
      closeWebSocketNormally(newConnection, 'CONNECTION_ERROR');
      handleClosed();
    });
  };
  newConnection.onclose = (event) => {
    stopWatching?.();
    console.info('WebSocket connection closed', {
      mailboxId,
      code: event.code,
      reason: event.reason,
      wasClean: event.wasClean,
    });
    handleClosed();
  };
  let messageQueue = Promise.resolve();
  newConnection.onmessage = (message: MessageEvent<unknown>) => {
    messageQueue = messageQueue
      .then(() =>
        handleIncomingMessage(newConnection, message, mailboxId, userId, dispatch, store, encoding),
      )
      .catch((error) => {
        recordWarn('Failed to handle WebSocket message', { error, mailboxId });
      });
  };
  return newConnection;
};

export const useConnectionEffect = (mailboxId: string) => {
  const intl = useIntl();
  const { data: user, isLoading: isQueryingUser } = useQueryCurrentUser();
  const apiEndpoint = useAtomValue(apiUrlAtom);
  const connectionState = useAtomValue(connectionStateAtom);
  const userId = user?.id ?? null;
  const store = useStore();
  const logout = useLogout(endDocumentSessions);
  const handledUnauthenticatedRef = useRef<number | null>(null);
  const dispatch = useSetAtom(chatAtom);

  useEffect(() => {
    if (connectionState.type !== 'ERROR') return;
    if (connectionState.code !== UNAUTHENTICATED) return;
    if (handledUnauthenticatedRef.current === connectionState.timestamp) return;
    handledUnauthenticatedRef.current = connectionState.timestamp;
    if (user == null) return;
    const question = documentSessionHost()?.hasUnsaved
      ? intl.formatMessage({
          defaultMessage:
            'Your session has expired, and you have unsaved note changes. Log out anyway? Cancel to copy them first.',
        })
      : intl.formatMessage({
          defaultMessage: "Your session has expired. You'll be logged out now.",
        });
    if (confirm(question)) logout();
  }, [connectionState, intl, logout, user]);

  // Attempts stop after a while without a network, so start over when it may be back.
  useEffect(() => {
    const isWaiting = connectionState.type === 'CLOSED' && connectionState.countdown > 0;
    const isNetworkError =
      connectionState.type === 'ERROR' && connectionState.code === NETWORK_ERROR;
    if (!isWaiting && !isNetworkError) return;
    const retry = () => dispatch({ type: 'retryConnection', payload: { mailboxId } });
    window.addEventListener('online', retry);
    const timer = isNetworkError ? window.setTimeout(retry, NETWORK_ERROR_RETRY_MS) : undefined;
    return () => {
      window.removeEventListener('online', retry);
      window.clearTimeout(timer);
    };
  }, [connectionState, dispatch, mailboxId]);

  useEffect(() => {
    if (!isUuid(mailboxId)) return;
    if (isQueryingUser) return;
    let disposed = false;
    const isDisposed = () => disposed || store.get(apiUrlAtom) !== apiEndpoint;
    let connectInFlight = false;
    let currentConnection: WebSocket | null = null;
    const performConnect = (): void => {
      if (connectInFlight || isDisposed()) return;
      connectInFlight = true;
      const chatState = store.get(chatAtom);
      void connect(
        apiEndpoint,
        mailboxId,
        userId,
        chatState.connection,
        chatState.cursor,
        dispatch,
        store,
        isDisposed,
      )
        .then((connectionResult) => {
          if (isDisposed() && connectionResult) {
            closeWebSocketNormally(connectionResult, 'CHAT_CONTEXT_DISPOSED');
            return;
          }
          currentConnection = connectionResult;
        })
        .finally(() => {
          connectInFlight = false;
          const latestConnectionState = store.get(connectionStateAtom);
          if (
            !isDisposed() &&
            latestConnectionState.type === 'CLOSED' &&
            latestConnectionState.countdown === 0
          ) {
            window.queueMicrotask(performConnect);
          }
        });
    };
    const unsub = store.sub(connectionStateAtom, () => {
      performConnect();
    });
    // The `store.sub` only triggers when the state changes,
    // so we need to call `performConnect` immediately.
    const handle = window.setTimeout(() => {
      if (currentConnection == null) {
        performConnect();
      }
    }, 0);
    return () => {
      disposed = true;
      window.clearTimeout(handle);
      unsub();
      const connection = store.get(connectionStateAtom);
      if (
        connectInFlight ||
        (store.get(apiUrlAtom) !== apiEndpoint &&
          (connection.type === 'ERROR' ||
            (connection.type === 'CONNECTING' && currentConnection === null)))
      ) {
        dispatch({ type: 'retryConnection', payload: { mailboxId } });
      }
      if (currentConnection) {
        closeWebSocketNormally(currentConnection, 'CHAT_CONTEXT_DISPOSED');
      }
    };
  }, [apiEndpoint, dispatch, isQueryingUser, mailboxId, store, userId]);
};
