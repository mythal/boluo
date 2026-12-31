import { get, post } from '@boluo/api-browser';
import { keepSessionsFresh } from '../documents/keep-sessions-fresh';
import { registerDocumentSessionHost } from '../documents/session-host';
import { documentTransport } from '../documents/transport';
import { captureException } from '../error';
import { createUnloadWarning } from '../unload-warning';
import { NoteSessions } from './NoteSessions';
import { uploadImage } from './upload-image';

export const noteSessions = new NoteSessions({
  makeTransport: (ref) => documentTransport(ref, { get, post }),
  uploadImage,
  onContentError: (error) => captureException(error),
  setUnloadWarning: createUnloadWarning(),
});

registerDocumentSessionHost('note', noteSessions);
keepSessionsFresh(noteSessions);
