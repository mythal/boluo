import { compressImageForUpload, type MediaPurpose } from '@boluo/utils/image-compress';
import { recordWarning } from '../error-reporting';

/** Compresses an image before upload, keeping the original if that fails. */
export const compressForUpload = (file: File, purpose: MediaPurpose): Promise<File> =>
  compressImageForUpload(file, purpose, (message, error) =>
    recordWarning(message, {
      source: 'media-compress',
      details: { error },
    }),
  );
