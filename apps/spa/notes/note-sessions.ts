import { get, post } from '@boluo/api-browser';
import { store } from '@boluo/store';
import { installDocumentSessionHost } from '../documents/session-host';
import { documentTransport } from '../documents/transport';
import { captureException } from '../error';
import { connectionStateAtom } from '../state/chat.atoms';
import { createUnloadWarning } from '../unload-warning';
import { NoteSessions } from './NoteSessions';
import { uploadImage } from './upload-image';

const POLL_INTERVAL_MS = 60_000;
/** Some people switch between windows all the time. */
const FOCUS_REFRESH_GAP_MS = 5000;

export const noteSessions = new NoteSessions({
  makeTransport: (ref) => documentTransport(ref, { get, post }),
  uploadImage,
  onContentError: (error) => captureException(error),
  warnBeforeUnload: createUnloadWarning(),
});

installDocumentSessionHost(noteSessions);

// These stay for as long as the page does, since sessions may outlive the panes.
window.setInterval(() => {
  if (document.visibilityState === 'visible') noteSessions.poll();
}, POLL_INTERVAL_MS);
let lastFocusRefresh = -Infinity;
window.addEventListener('focus', () => {
  if (performance.now() - lastFocusRefresh < FOCUS_REFRESH_GAP_MS) return;
  lastFocusRefresh = performance.now();
  noteSessions.refresh();
});
window.addEventListener('online', () => noteSessions.refresh());
store.sub(connectionStateAtom, () => {
  if (store.get(connectionStateAtom).type === 'CONNECTED') noteSessions.reconnected();
});
