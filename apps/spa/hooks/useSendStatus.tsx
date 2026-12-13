import { type StatusKind } from '@boluo/api';
import { normalizeStatusFocus, STATUS_REFRESH_INTERVAL_MS } from '@boluo/api/status';
import { useAtomValue, useStore } from 'jotai';
import { useEffect } from 'react';
import { useIsMobileViewport } from '../breakpoint';
import { connectionStateAtom } from '../state/chat.atoms';
import { desktopVisibleChannelIdsAtom, mobileVisibleChannelIdsAtom } from '../state/view.atoms';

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
  const isMobile = useIsMobileViewport();
  const connectionState = useAtomValue(connectionStateAtom);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (connectionState.type !== 'CONNECTED') {
      return;
    }
    const connection = connectionState.connection;
    const visibleChannelsAtom = isMobile
      ? mobileVisibleChannelIdsAtom
      : desktopVisibleChannelIdsAtom;

    const sendCurrentStatus = () => {
      const channelIds = store.get(visibleChannelsAtom);
      sendStatus(
        connection,
        document.visibilityState === 'visible' ? 'ONLINE' : 'AWAY',
        normalizeStatusFocus(channelIds),
      );
    };
    sendCurrentStatus();
    const unsubscribePanes = store.sub(visibleChannelsAtom, sendCurrentStatus);
    const pulse = window.setInterval(() => {
      if (document.visibilityState === 'visible') sendCurrentStatus();
    }, STATUS_REFRESH_INTERVAL_MS);
    document.addEventListener('visibilitychange', sendCurrentStatus);
    return () => {
      window.clearInterval(pulse);
      unsubscribePanes();
      document.removeEventListener('visibilitychange', sendCurrentStatus);
    };
  }, [connectionState, isMobile, store]);
}
