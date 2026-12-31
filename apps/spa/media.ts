import type { IntlShape } from 'react-intl';
import { type FetchFailError, type ApiError, PreSignResult } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { Err, Ok, type Result } from '@boluo/utils/result';
import { timeout } from '@boluo/utils/async';
import { recordError, recordWarn } from './error';
import { compressImageForUpload, type MediaPurpose } from '@boluo/utils/image-compress';

export const mediaMaxSizeMb = 8;
export const mediaMaxSizeByte = mediaMaxSizeMb * 1024 * 1024;
export const mediaToCropMaxSizeMb = 50;
export const mediaToCropMaxSizeByte = mediaToCropMaxSizeMb * 1024 * 1024;

export const supportedMediaType = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

interface S3Error {
  type: 'S3_ERROR';
  status: number;
}

export const makeMediaPublicUrl = (raw: unknown) => {
  if (typeof raw !== 'string') {
    throw new Error('The public media URL is not defined');
  }
  let url = raw;
  if (url.endsWith('/')) {
    url = raw.slice(0, -1);
  }
  try {
    new URL(url);
  } catch (e) {
    throw new Error('The public media URL is not valid', { cause: e });
  }
  return url;
};

const aborted = (signal: AbortSignal | undefined): Err<FetchFailError> =>
  new Err({ code: 'FETCH_FAIL', cause: signal?.reason as unknown });

interface UploadOptions {
  readonly signal?: AbortSignal;
  /** Told how much is sent, from 0 to 1. */
  readonly onProgress?: (progress: number) => void;
}

/** Slow connections take long, but they still move. */
export const STALLED_AFTER_MS = 30_000;

/** `fetch` does not tell how much it has sent. */
const putFile = (
  file: File,
  presignedUrl: string,
  { signal, onProgress }: UploadOptions,
): Promise<Result<void, S3Error | FetchFailError | TimeoutError>> =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve(aborted(signal));
    const request = new XMLHttpRequest();
    let stalled: ReturnType<typeof setTimeout>;
    const abort = () => request.abort();
    const settle = (result: Result<void, S3Error | FetchFailError | TimeoutError>) => {
      clearTimeout(stalled);
      signal?.removeEventListener('abort', abort);
      resolve(result);
    };
    const expectProgress = () => {
      clearTimeout(stalled);
      stalled = setTimeout(() => {
        settle(new Err({ type: 'TIMEOUT' }));
        request.abort();
      }, STALLED_AFTER_MS);
    };
    request.upload.onprogress = ({ loaded, total }) => {
      expectProgress();
      onProgress?.(total > 0 ? loaded / total : 0);
    };
    request.onload = () => {
      const { status } = request;
      if (status >= 200 && status < 300) return settle(new Ok(undefined));
      recordWarn('Failed to upload the image to S3', { status });
      settle(new Err({ type: 'S3_ERROR', status }));
    };
    request.onerror = () =>
      settle(new Err({ code: 'FETCH_FAIL', cause: new Error('Upload failed') }));
    request.onabort = () => settle(aborted(signal));
    signal?.addEventListener('abort', abort);
    request.open('PUT', presignedUrl);
    request.setRequestHeader('Content-Type', file.type);
    expectProgress();
    request.send(file);
  });

export type MediaError = 'MEDIA_TOO_LARGE' | 'MEDIA_TYPE_NOT_SUPPORTED';

export const validateMedia = (
  file: File | string | null | undefined,
  maxSizeByte: number = mediaMaxSizeByte,
): Result<void, MediaError> => {
  if (typeof file === 'string') {
    return new Ok(undefined);
  }
  if (file == null) {
    return new Ok(undefined);
  }
  if (file.size > maxSizeByte) {
    return new Err('MEDIA_TOO_LARGE');
  }
  if (!supportedMediaType.includes(file.type)) {
    return new Err('MEDIA_TYPE_NOT_SUPPORTED');
  }
  return new Ok(undefined);
};

export const validateMediaToCrop = (file: File): Result<void, MediaError> =>
  validateMedia(file, mediaToCropMaxSizeByte);

export const formatMediaError = (
  intl: IntlShape,
  error: MediaError,
  sizeLimitMb: number = mediaMaxSizeMb,
): string =>
  error === 'MEDIA_TOO_LARGE'
    ? intl.formatMessage(
        { defaultMessage: 'File size must be less than {sizeLimit}M.' },
        { sizeLimit: sizeLimitMb },
      )
    : intl.formatMessage({ defaultMessage: 'Unsupported media type.' });

interface PreSignFail {
  type: 'PRESIGN_FAIL';
  err: ApiError;
}

interface MediaValidationError {
  type: 'MEDIA_VALIDATION_ERROR';
  err: MediaError;
}

interface TimeoutError {
  type: 'TIMEOUT';
}

const PRESIGN_TIMEOUT = 2000;

export type UploadError =
  PreSignFail | MediaValidationError | FetchFailError | S3Error | TimeoutError;

const TIMEOUT = 'TIMEOUT';

const presign = async (
  file: File,
): Promise<Result<{ url: string; mediaId: string }, UploadError>> => {
  const validateResult = validateMedia(file);
  if (!validateResult.isOk) {
    return new Err({ type: 'MEDIA_VALIDATION_ERROR', err: validateResult.err });
  }
  const makePresignPromise = () =>
    post('/media/presigned', { filename: file.name, mimeType: file.type, size: file.size }, {});
  const makeTimeoutPromise = () => timeout(PRESIGN_TIMEOUT);

  let presignResult = await Promise.race([makePresignPromise(), makeTimeoutPromise()]);
  if (presignResult === TIMEOUT || !presignResult.isOk) {
    // Retry
    presignResult = await Promise.race([makePresignPromise(), makeTimeoutPromise()]);
  }
  if (presignResult === TIMEOUT) {
    return new Err({ type: TIMEOUT });
  }
  if (presignResult.isErr) {
    return new Err({ type: 'PRESIGN_FAIL', err: presignResult.err });
  }
  const { url, mediaId } = presignResult.some;
  return new Ok({ url, mediaId });
};

export const uploadWithoutCompression = async (
  file: File,
  options: UploadOptions = {},
): Promise<Result<{ mediaId: string }, UploadError>> => {
  const presignResult = await presign(file);
  if (!presignResult.isOk) {
    return new Err(presignResult.err);
  }
  const { url, mediaId } = presignResult.some;
  const uploadResult = await putFile(file, url, options);
  if (uploadResult.isErr) return uploadResult;
  return new Ok({ mediaId });
};

export const upload = async (
  original: File,
  purpose: MediaPurpose,
  options: UploadOptions = {},
): Promise<Result<{ mediaId: string }, UploadError>> => {
  const validateResult = validateMedia(original);
  if (!validateResult.isOk) {
    return new Err({ type: 'MEDIA_VALIDATION_ERROR', err: validateResult.err });
  }
  const file = await compressImageForUpload(original, purpose, (message, error) =>
    recordWarn(message, { error }),
  );
  if (options.signal?.aborted) return aborted(options.signal);
  return uploadWithoutCompression(file, options);
};
