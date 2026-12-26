import type { ApiError, ApiErrorCode } from '@boluo/api';

const FINAL_ERROR_CODES: ReadonlySet<ApiErrorCode> = new Set([
  'NOT_FOUND',
  'NO_PERMISSION',
  'UNAUTHENTICATED',
]);

/** Once data has loaded, only final errors count, so a failed refresh keeps unsaved edits. */
export const blockingError = (query: {
  readonly data: unknown;
  readonly error: ApiError | undefined;
}): ApiError | null => {
  const { data, error } = query;
  if (error == null) return null;
  return data === undefined || FINAL_ERROR_CODES.has(error.code) ? error : null;
};
