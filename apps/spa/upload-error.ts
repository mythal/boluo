import { isApiError } from '@boluo/api';
import { explainError } from '@boluo/locale/errors';
import type { IntlShape } from 'react-intl';
import { formatMediaError, type UploadError } from './media';

const isUploadError = (cause: unknown): cause is Exclude<UploadError, { code: string }> => {
  if (typeof cause !== 'object' || cause == null || !('type' in cause)) return false;
  const { type } = cause;
  return (
    type === 'MEDIA_VALIDATION_ERROR' ||
    type === 'TIMEOUT' ||
    type === 'PRESIGN_FAIL' ||
    type === 'S3_ERROR'
  );
};

/** Explains what an upload, or a request that followed it, failed with. */
export const explainUploadError = (intl: IntlShape, cause: unknown): string => {
  if (isApiError(cause) || !isUploadError(cause)) return explainError(intl, cause);
  switch (cause.type) {
    case 'MEDIA_VALIDATION_ERROR':
      return formatMediaError(intl, cause.err);
    case 'TIMEOUT':
      return intl.formatMessage({ defaultMessage: 'The image upload timed out.' });
    case 'PRESIGN_FAIL':
      return explainError(intl, cause.err);
    case 'S3_ERROR':
      return intl.formatMessage({ defaultMessage: 'The image could not be uploaded.' });
  }
};
