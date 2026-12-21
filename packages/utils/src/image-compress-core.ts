/**
 * Image compression before upload. Runs in a worker (`image-compress.worker.ts`),
 * so it only uses worker-safe APIs. Apps call `compressImageForUpload` from
 * `image-compress.ts` instead.
 *
 * Images are downscaled to a size that fits how they are displayed and
 * re-encoded as WebP. Anything that cannot be handled safely (GIFs, animated
 * PNG/WebP, decode or encode failures) is uploaded unchanged.
 */

export type MediaPurpose = 'message' | 'avatar' | 'portrait';

const MAX_DIMENSION: Record<MediaPurpose, number> = {
  message: 2560,
  avatar: 512,
  portrait: 1024,
};

const PHOTO_QUALITY = 0.85;
/** PNG sources are often maps and screenshots, where hard edges show artifacts. */
const PNG_SOURCE_QUALITY = 0.92;

/** Files this small that already fit are left alone to avoid generation loss. */
const SKIP_BELOW_BYTES = 256 * 1024;

const readFourCC = (bytes: Uint8Array, offset: number): string =>
  String.fromCharCode(...bytes.subarray(offset, offset + 4));

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Whether the bytes may be an animated PNG (APNG) or an animated WebP. A PNG
 * whose header is cut off before the answer is known counts as animated, so it
 * is left alone rather than flattened.
 */
export const mayBeAnimated = (bytes: Uint8Array): boolean => {
  if (PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) {
    // An APNG declares `acTL` before the first `IDAT` chunk.
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = PNG_SIGNATURE.length;
    while (offset + 8 <= bytes.length) {
      const length = view.getUint32(offset);
      const type = readFourCC(bytes, offset + 4);
      if (type === 'acTL') return true;
      if (type === 'IDAT' || type === 'IEND') return false;
      offset += 12 + length;
    }
    return true;
  }
  if (bytes.length >= 21 && readFourCC(bytes, 0) === 'RIFF' && readFourCC(bytes, 8) === 'WEBP') {
    // Extended WebP files carry an animation flag in the `VP8X` header.
    return readFourCC(bytes, 12) === 'VP8X' && (bytes[20]! & 0x02) !== 0;
  }
  return false;
};

export const fitWithin = (
  width: number,
  height: number,
  maxDimension: number,
): { width: number; height: number } => {
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

const EXTENSIONS: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export const replaceExtension = (filename: string, mimeType: string): string => {
  const extension = EXTENSIONS[mimeType];
  if (extension == null) return filename;
  const dot = filename.lastIndexOf('.');
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  return `${stem}.${extension}`;
};

/** Browsers that cannot encode WebP (e.g. Safari) silently return PNG instead. */
const encode = async (canvas: OffscreenCanvas, sourceType: string): Promise<Blob> => {
  const quality = sourceType === 'image/png' ? PNG_SOURCE_QUALITY : PHOTO_QUALITY;
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality });
  if (blob.type === 'image/webp' || sourceType !== 'image/jpeg') return blob;
  return canvas.convertToBlob({ type: 'image/jpeg', quality });
};

/** Enough to reach the first `IDAT` of any reasonable PNG and the WebP header. */
const ANIMATION_HEADER_BYTES = 1024 * 1024;

/**
 * Returns a smaller version of the image, or the original file when compression
 * does not help. Callers pass only types `isCompressibleType` accepts.
 */
export const compressImage = async (file: File, purpose: MediaPurpose): Promise<File> => {
  if (file.type !== 'image/jpeg') {
    const header = await file.slice(0, ANIMATION_HEADER_BYTES).arrayBuffer();
    if (mayBeAnimated(new Uint8Array(header))) return file;
  }

  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  let blob: Blob;
  try {
    const target = fitWithin(bitmap.width, bitmap.height, MAX_DIMENSION[purpose]);
    const resized = target.width !== bitmap.width || target.height !== bitmap.height;
    if (!resized && file.size <= SKIP_BELOW_BYTES) return file;

    const canvas = new OffscreenCanvas(target.width, target.height);
    const context = canvas.getContext('2d');
    if (context == null) return file;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, target.width, target.height);
    blob = await encode(canvas, file.type);
  } finally {
    bitmap.close();
  }
  if (blob.size >= file.size) return file;
  return new File([blob], replaceExtension(file.name, blob.type), {
    type: blob.type,
    lastModified: file.lastModified,
  });
};
