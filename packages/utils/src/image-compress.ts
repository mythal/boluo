// Type-only imports keep the compressor itself out of the main bundle; only
// the worker loads it.
import type { MediaPurpose } from './image-compress-core';
import type { CompressRequest, CompressResponse } from './image-compress.worker';
import type { ImageCropArea } from './image-crop-geometry';

export type { MediaPurpose } from './image-compress-core';

const COMPRESSIBLE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** GIFs are skipped because they may be animated; other types are not images we handle. */
export const isCompressibleType = (mimeType: string): boolean =>
  COMPRESSIBLE_TYPES.includes(mimeType);

/** Generous: a large photo on a slow phone takes a few seconds at most. */
const COMPRESS_TIMEOUT_MS = 20000;
/** Crop sources can be much larger, and there is no original to fall back to. */
const CROP_TIMEOUT_MS = 60000;

const canUseWorker = (): boolean =>
  typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';

const runImageWorker = async (request: CompressRequest, timeoutMs: number): Promise<File> => {
  let worker: Worker;
  try {
    worker = new Worker(new URL('./image-compress.worker.ts', import.meta.url), {
      type: 'module',
    });
  } catch (error) {
    throw new Error('Failed to start the image compression worker', { cause: error });
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<File>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Image compression timed out')), timeoutMs);
      worker.addEventListener('message', ({ data }: MessageEvent<CompressResponse>) => {
        if (data.type === 'result') resolve(data.file);
        else reject(new Error('Failed to compress the image', { cause: data.message }));
      });
      worker.addEventListener('error', (event) =>
        reject(new Error('The image compression worker failed', { cause: event.message })),
      );
      try {
        worker.postMessage(request);
      } catch (error) {
        reject(new Error('Failed to send the image to the compression worker', { cause: error }));
      }
    });
  } finally {
    // A worker per upload releases decoded images as soon as it is done.
    clearTimeout(timer);
    worker.terminate();
  }
};

/**
 * Downscales and re-encodes an image in a worker before upload. Resolves to the
 * original file whenever compression is unavailable, fails, or does not help;
 * `onFailure` is told why in the failure cases.
 */
export const compressImageForUpload = async (
  file: File,
  purpose: MediaPurpose,
  onFailure?: (message: string, error: unknown) => void,
): Promise<File> => {
  if (!isCompressibleType(file.type) || !canUseWorker()) return file;
  try {
    return await runImageWorker({ file, purpose }, COMPRESS_TIMEOUT_MS);
  } catch (error) {
    const { message, cause } = error as Error;
    onFailure?.(`${message}, uploading the original`, cause);
    return file;
  }
};

export const cropImageForUpload = (
  file: File,
  purpose: MediaPurpose,
  crop: ImageCropArea,
): Promise<File> => runImageWorker({ file, purpose, crop }, CROP_TIMEOUT_MS);
