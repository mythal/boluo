import { store } from '@boluo/store';
import { connectionStateAtom } from '../state/chat.atoms';

const POLL_INTERVAL_MS = 60_000;
const MIN_FOCUS_RETRY_INTERVAL_MS = 5000;

interface KeptSessions {
  poll(): void;
  retryNow(): void;
  resumeStopped(): void;
}

/** Never unsubscribes, since sessions may outlive the panes. */
export const keepSessionsFresh = (sessions: KeptSessions): void => {
  window.setInterval(() => {
    if (document.visibilityState === 'visible') sessions.poll();
  }, POLL_INTERVAL_MS);
  let lastFocusRetry = -Infinity;
  window.addEventListener('focus', () => {
    if (performance.now() - lastFocusRetry < MIN_FOCUS_RETRY_INTERVAL_MS) return;
    lastFocusRetry = performance.now();
    sessions.retryNow();
  });
  window.addEventListener('online', () => sessions.retryNow());
  store.sub(connectionStateAtom, () => {
    if (store.get(connectionStateAtom).type === 'CONNECTED') sessions.resumeStopped();
  });
};
