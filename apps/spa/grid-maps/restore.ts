import type { ApiError, ApiErrorCode, RestoredDocumentVersion } from '@boluo/api';
import type { DocumentSession, Outcome } from '@boluo/document-sync';
import { type GridMapDocumentContent, restoreGridMapVersion } from '@boluo/grid-map/content';
import type { Result } from '@boluo/utils/result';
import { VERSION_NAME_MAX_LENGTH } from '../documents/metadata';
import type { ContentStatus } from '../documents/status';
import { type FailedRead, READ_FAILURES } from '../documents/transport';
import { truncateUnicode } from '../entries/metadata';
import type { ConnectionState } from '../state/connection.reducer';

export const RESTORE_FAILURES = {
  ...READ_FAILURES,
  CONFLICT: { kind: 'refused', reason: 'archived' },
  BAD_REQUEST: { kind: 'refused', reason: 'not-found' },
  VALIDATION_FAIL: { kind: 'refused', reason: 'not-found' },
  PAYLOAD_TOO_LARGE: { kind: 'refused', reason: 'archived' },
} satisfies Record<ApiErrorCode, FailedRead>;

export const canRestoreGridMapVersion = (
  status: ContentStatus,
  connectionType: ConnectionState['type'],
  isLocked = false,
): boolean => status.kind === 'saved' && connectionType === 'CONNECTED' && !isLocked;

export const truncateVersionName = (raw: string): string =>
  truncateUnicode(raw.trim(), VERSION_NAME_MAX_LENGTH).trim();

export type RestoreGridMapResult =
  | { readonly kind: 'restored' }
  | { readonly kind: 'refused'; readonly error: ApiError }
  | { readonly kind: 'session-stopped' }
  | { readonly kind: 'reloaded' }
  | { readonly kind: 'locked' }
  | { readonly kind: 'flush-failed' };

export interface ExecuteGridMapRestoreOptions {
  readonly session: Pick<DocumentSession<GridMapDocumentContent>, 'content' | 'flush' | 'catchUp'>;
  readonly sendRestore: (
    submissionId: string,
  ) => Promise<Result<RestoredDocumentVersion, ApiError>>;
  readonly discardSession: () => void;
  readonly refreshVersions: () => void;
  readonly createSubmissionId?: () => string;
}

export const executeGridMapVersionRestore = async ({
  session,
  sendRestore,
  discardSession,
  refreshVersions,
  createSubmissionId = () => crypto.randomUUID(),
}: ExecuteGridMapRestoreOptions): Promise<RestoreGridMapResult> => {
  if (session.content.isLocked) {
    return { kind: 'locked' };
  }
  const submissionId = createSubmissionId();
  const state: {
    lastOutcome: Outcome<{ readonly seq: number }> | null;
    lastError: ApiError | null;
  } = { lastOutcome: null, lastError: null };

  try {
    const restored = await restoreGridMapVersion(session, async () => {
      const result = await sendRestore(submissionId);
      if (result.isOk) {
        state.lastError = null;
        state.lastOutcome = { kind: 'ok', value: { seq: result.some.seq } };
        return state.lastOutcome;
      }
      state.lastError = result.err;
      state.lastOutcome = RESTORE_FAILURES[result.err.code];
      return state.lastOutcome;
    });

    if (restored) return { kind: 'restored' };

    if (state.lastOutcome == null) {
      return { kind: 'flush-failed' };
    }
    if (state.lastOutcome.kind === 'refused' && state.lastError != null) {
      return { kind: 'refused', error: state.lastError };
    }
    if (state.lastOutcome.kind === 'ok') {
      return { kind: 'session-stopped' };
    }
    discardSession();
    return { kind: 'reloaded' };
  } finally {
    refreshVersions();
  }
};
