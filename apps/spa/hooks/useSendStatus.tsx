import { type StatusKind } from '@boluo/api';
import { normalizeStatusFocus, STATUS_REFRESH_INTERVAL_MS } from '@boluo/api/status';
import { useAtomValue, useStore } from 'jotai';
import { useEffect } from 'react';
import { connectionStateAtom } from '../state/chat.atoms';
import { openChannelIdsAtom } from '../state/view.atoms';

const getFocusedChannels = (channelIds: string[]): string[] => normalizeStatusFocus(channelIds);

function sendStatus(connection: WebSocket, status: StatusKind, focus: string[]) {
  if (connection.readyState !== WebSocket.OPEN) {
    return;
  }
  connection.send(
    JSON.stringify({
      type: 'STATUS',
      kind: status,
      focus,
    }),
  );
}

export function useSendStatus() {
  const store = useStore();
  const connectionState = useAtomValue(connectionStateAtom);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (connectionState.type !== 'CONNECTED') {
      return;
    }
    const connection = connectionState.connection;
    const sendCurrentStatus = () => {
      sendStatus(
        connection,
        document.visibilityState === 'visible' ? 'ONLINE' : 'AWAY',
        getFocusedChannels(store.get(openChannelIdsAtom)),
      );
    };
    sendCurrentStatus();
    const unsubscribeChannels = store.sub(openChannelIdsAtom, sendCurrentStatus);
    const pulse = window.setInterval(() => {
      if (document.visibilityState === 'visible') sendCurrentStatus();
    }, STATUS_REFRESH_INTERVAL_MS);
    document.addEventListener('visibilitychange', sendCurrentStatus);
    return () => {
      window.clearInterval(pulse);
      unsubscribeChannels();
      document.removeEventListener('visibilitychange', sendCurrentStatus);
    };
  }, [connectionState, store]);
}
