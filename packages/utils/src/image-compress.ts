// Type-only imports keep the compressor itself out of the main bundle; only
// the worker loads it.
import type { MediaPurpose } from './image-compress-core';
import type { CompressRequest, CompressResponse } from './image-compress.worker';

export type { MediaPurpose } from './image-compress-core';

const COMPRESSIBLE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** GIFs are skipped because they may be animated; other types are not images we handle. */
export const isCompressibleType = (mimeType: string): boolean =>
  COMPRESSIBLE_TYPES.includes(mimeType);

/** Generous: a large photo on a slow phone takes a few seconds at most. */
const COMPRESS_TIMEOUT = 20000;

/**
 * Downscales and re-encodes an image in a worker before upload. Resolves to the
 * original file whenever compression is unavailable, fails, or does not help;
 * `onFailure` is told why in the failure cases.
 */
export const compressImageForUpload = (
  file: File,
  purpose: MediaPurpose,
  onFailure?: (message: string, error: unknown) => void,
): Promise<File> => {
  if (
    !isCompressibleType(file.type) ||
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined'
  ) {
    return Promise.resolve(file);
  }
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./image-compress.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch (error) {
      onFailure?.('Failed to start the image compression worker, uploading the original', error);
      resolve(file);
      return;
    }
    // A worker per upload releases decoded images as soon as it is done.
    const finish = (result: File, failure?: string, error?: unknown) => {
      clearTimeout(timer);
      worker.terminate();
      if (failure) onFailure?.(failure, error);
      resolve(result);
    };
    const timer = setTimeout(
      () => finish(file, 'Image compression timed out, uploading the original'),
      COMPRESS_TIMEOUT,
    );
    worker.addEventListener('message', ({ data }: MessageEvent<CompressResponse>) => {
      if (data.type === 'result') finish(data.file);
      else finish(file, 'Failed to compress the image, uploading the original', data.message);
    });
    worker.addEventListener('error', (event) =>
      finish(file, 'The image compression worker failed, uploading the original', event.message),
    );
    try {
      worker.postMessage({ file, purpose } satisfies CompressRequest);
    } catch (error) {
      finish(
        file,
        'Failed to send the image to the compression worker, uploading the original',
        error,
      );
    }
  });
};
