import { compressImage, type MediaPurpose } from './image-compress-core';

export interface CompressRequest {
  file: File;
  purpose: MediaPurpose;
}

export type CompressResponse = { type: 'result'; file: File } | { type: 'error'; message: string };

const worker = self as unknown as Worker;
worker.addEventListener('message', ({ data: { file, purpose } }: MessageEvent<CompressRequest>) => {
  compressImage(file, purpose).then(
    (compressed) =>
      worker.postMessage({ type: 'result', file: compressed } satisfies CompressResponse),
    (error: unknown) =>
      worker.postMessage({
        type: 'error',
        message: error instanceof Error ? error.message : String(error),
      } satisfies CompressResponse),
  );
});
