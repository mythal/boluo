import { compressImage, cropAndCompressImage, type MediaPurpose } from './image-compress-core';
import type { ImageCropArea } from './image-crop-geometry';

export interface CompressRequest {
  file: File;
  purpose: MediaPurpose;
  crop?: ImageCropArea;
}

export type CompressResponse = { type: 'result'; file: File } | { type: 'error'; message: string };

const worker = self as unknown as Worker;
worker.addEventListener(
  'message',
  ({ data: { file, purpose, crop } }: MessageEvent<CompressRequest>) => {
    const task =
      crop != null ? cropAndCompressImage(file, purpose, crop) : compressImage(file, purpose);
    task.then(
      (processed) =>
        worker.postMessage({ type: 'result', file: processed } satisfies CompressResponse),
      (error: unknown) =>
        worker.postMessage({
          type: 'error',
          message: error instanceof Error ? error.message : String(error),
        } satisfies CompressResponse),
    );
  },
);
