import type { ApiError, ApiErrorCode } from '@boluo/api';

/** Errors meaning the data is gone or out of reach, not that a refresh failed for now. */
const FINAL_ERROR_CODES: ReadonlySet<ApiErrorCode> = new Set([
  'NOT_FOUND',
  'NO_PERMISSION',
  'UNAUTHENTICATED',
]);

/**
 * The error to show in place of the data. SWR keeps data when a refresh fails, so after the first
 * load only final errors count; otherwise an open editor would be torn down with unsaved edits.
 */
export const blockingError = (query: {
  readonly data: unknown;
  readonly error: ApiError | undefined;
}): ApiError | null => {
  const { data, error } = query;
  if (error == null) return null;
  return data === undefined || FINAL_ERROR_CODES.has(error.code) ? error : null;
};
