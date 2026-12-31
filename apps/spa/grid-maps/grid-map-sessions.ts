import { get, post } from '@boluo/api-browser';
import { GRID_MAP_MAX_UPDATE_BYTES } from '@boluo/document-sync';
import { keepSessionsFresh } from '../documents/keep-sessions-fresh';
import { registerDocumentSessionHost } from '../documents/session-host';
import { documentTransport } from '../documents/transport';
import { captureException } from '../error';
import { createUnloadWarning } from '../unload-warning';
import { GridMapSessions } from './GridMapSessions';

export const gridMapSessions = new GridMapSessions({
  makeTransport: (ref) =>
    documentTransport(ref, { get, post }, { maxUpdateBytes: GRID_MAP_MAX_UPDATE_BYTES }),
  onContentError: (error) => captureException(error),
  setUnloadWarning: createUnloadWarning(),
});

registerDocumentSessionHost('grid-map', gridMapSessions);
keepSessionsFresh(gridMapSessions);
