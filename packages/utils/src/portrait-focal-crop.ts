import type { CSSProperties } from 'react';
import { clamp } from './number';

export interface NormalizedSquareCrop {
  x: number;
  y: number;
  widthFraction: number;
  heightFraction: number;
}

const MAX_ANALYSIS_DIMENSION = 96;
const ZOOM_SCALES = [0.46, 0.58, 0.72, 0.86, 1.0] as const;
/** Below 1, so that larger windows win when the detail density is similar. */
const AREA_EXPONENT = 0.86;

const cropCacheBySrc = new Map<string, NormalizedSquareCrop | null>();

const getSkinScore = (r: number, g: number, b: number): number => {
  const max = Math.max(r, g, b);
  if (max < 40) return 0;
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const dr = rn - 0.78;
  const dg = gn - 0.6;
  const db = bn - 0.5;
  const dist = Math.sqrt(dr * dr + dg * dg + db * db);
  if (r <= g || g <= b * 0.85) return 0;
  return clamp(1 - dist / 0.45, 0, 1);
};

const getSaturation = (r: number, g: number, b: number): number => {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === 0) return 0;
  return (max - min) / max;
};

const buildIntegralImage = (grid: Float32Array, width: number, height: number): Float64Array => {
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const srcRow = y * width;
    const dstRow = (y + 1) * stride;
    const prevRow = y * stride;
    for (let x = 0; x < width; x++) {
      rowSum += grid[srcRow + x]!;
      integral[dstRow + x + 1] = integral[prevRow + x + 1]! + rowSum;
    }
  }
  return integral;
};

const rectSum = (
  integral: Float64Array,
  stride: number,
  x: number,
  y: number,
  size: number,
): number => {
  const x2 = x + size;
  const y2 = y + size;
  return (
    integral[y2 * stride + x2]! -
    integral[y * stride + x2]! -
    integral[y2 * stride + x]! +
    integral[y * stride + x]!
  );
};

export const analyzePortraitRgba = (
  data: Uint8ClampedArray,
  w: number,
  h: number,
): NormalizedSquareCrop => {
  const totalPixels = w * h;
  const luma = new Float32Array(totalPixels);
  const alpha = new Float32Array(totalPixels);
  let transparentCount = 0;
  let minOpaqueX = w;
  let maxOpaqueX = 0;
  let minOpaqueY = h;
  let maxOpaqueY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const p = i * 4;
      const a = data[p + 3]! / 255;
      alpha[i] = a;
      if (a < 0.8) {
        transparentCount++;
      } else {
        if (x < minOpaqueX) minOpaqueX = x;
        if (x > maxOpaqueX) maxOpaqueX = x;
        if (y < minOpaqueY) minOpaqueY = y;
        if (y > maxOpaqueY) maxOpaqueY = y;
      }
      luma[i] = (0.299 * data[p]! + 0.587 * data[p + 1]! + 0.114 * data[p + 2]!) / 255;
    }
  }

  const hasTransparency =
    transparentCount > totalPixels * 0.06 && maxOpaqueX > minOpaqueX && maxOpaqueY > minOpaqueY;

  const subjectTopY = hasTransparency ? minOpaqueY / h : 0;
  const subjectHeight = hasTransparency ? Math.max(0.15, (maxOpaqueY - minOpaqueY) / h) : 1;
  const subjectCenterX = hasTransparency ? (minOpaqueX + maxOpaqueX) / (2 * w) : 0.5;
  const targetY = subjectTopY + subjectHeight * 0.24;

  const importance = new Float32Array(totalPixels);
  for (let y = 1; y < h - 1; y++) {
    const ny = y / h;
    const dy = (ny - targetY) / Math.max(0.22, subjectHeight * 0.34);
    const verticalPrior = Math.exp(-0.5 * dy * dy);
    const lowerPenalty = ny > subjectTopY + subjectHeight * 0.62 ? 0.55 : 1;

    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const a = alpha[i]!;
      if (a < 0.2) continue;

      const p = i * 4;
      const r = data[p]!;
      const g = data[p + 1]!;
      const b = data[p + 2]!;

      const tl = luma[(y - 1) * w + (x - 1)]!;
      const tc = luma[(y - 1) * w + x]!;
      const tr = luma[(y - 1) * w + (x + 1)]!;
      const ml = luma[y * w + (x - 1)]!;
      const mr = luma[y * w + (x + 1)]!;
      const bl = luma[(y + 1) * w + (x - 1)]!;
      const bc = luma[(y + 1) * w + x]!;
      const br = luma[(y + 1) * w + (x + 1)]!;

      const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const edge = clamp(Math.sqrt(gx * gx + gy * gy) * 0.65, 0, 1);

      const sat = getSaturation(r, g, b);
      const skin = getSkinScore(r, g, b);

      const nx = x / w;
      const dx = (nx - subjectCenterX) / 0.36;
      const horizontalPrior = 0.65 + 0.35 * Math.exp(-0.5 * dx * dx);

      const edgeMargin = Math.min(nx, 1 - nx, ny, 1 - ny);
      const borderWeight = edgeMargin < 0.04 ? 0.45 : 1;

      const detailScore = edge * 0.62 + sat * 0.16 + skin * 0.22;
      const priorWeight = (0.35 + 0.65 * verticalPrior) * horizontalPrior * lowerPenalty;
      importance[i] = a * (detailScore + 0.08 * verticalPrior) * priorWeight * borderWeight;
    }
  }

  const integral = buildIntegralImage(importance, w, h);
  const stride = w + 1;
  const minSide = Math.min(w, h);
  const step = Math.max(1, Math.floor(minSide / 32));

  let bestScore = -1;
  let bestX = 0;
  let bestY = 0;
  let bestSize = minSide;

  for (const scaleFactor of ZOOM_SCALES) {
    const size = clamp(Math.round(minSide * scaleFactor), 4, minSide);
    const maxX = w - size;
    const maxY = h - size;
    const areaNorm = Math.pow(size * size, AREA_EXPONENT);
    const scalePrior = 0.92 + 0.08 * scaleFactor;

    for (let y = 0; y <= maxY; y += step) {
      for (let x = 0; x <= maxX; x += step) {
        const sum = rectSum(integral, stride, x, y, size);
        const centerY = (y + size * 0.5) / h;
        const centerDy = (centerY - targetY) / Math.max(0.25, subjectHeight * 0.45);
        const windowPrior = 0.78 + 0.22 * Math.exp(-0.5 * centerDy * centerDy);
        const score = (sum / areaNorm) * scalePrior * windowPrior;
        if (score > bestScore) {
          bestScore = score;
          bestX = x;
          bestY = y;
          bestSize = size;
        }
      }
    }
  }

  return {
    x: bestX / w,
    y: bestY / h,
    widthFraction: bestSize / w,
    heightFraction: bestSize / h,
  };
};

const analyzePortraitImage = (image: HTMLImageElement): NormalizedSquareCrop | null => {
  const naturalWidth = image.naturalWidth;
  const naturalHeight = image.naturalHeight;
  if (naturalWidth <= 0 || naturalHeight <= 0) return null;

  const scale = Math.min(1, MAX_ANALYSIS_DIMENSION / Math.max(naturalWidth, naturalHeight));
  const w = Math.max(16, Math.round(naturalWidth * scale));
  const h = Math.max(16, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx == null) return null;

  try {
    ctx.drawImage(image, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    return analyzePortraitRgba(data, w, h);
  } catch {
    return null;
  }
};

export const getCachedPortraitFocalCrop = (src: string): NormalizedSquareCrop | null =>
  cropCacheBySrc.get(src) ?? null;

/** A cross-origin `image` needs `crossOrigin="anonymous"`, or its pixels cannot be read. */
export const resolvePortraitFocalCrop = (
  src: string,
  image: HTMLImageElement,
): NormalizedSquareCrop | null => {
  const cached = cropCacheBySrc.get(src);
  if (cached !== undefined) return cached;

  const result = analyzePortraitImage(image);
  cropCacheBySrc.set(src, result);
  return result;
};

export const cropToImgStyle = (crop: NormalizedSquareCrop): CSSProperties => {
  const scaleX = 1 / crop.widthFraction;
  const scaleY = 1 / crop.heightFraction;
  return {
    width: `${scaleX * 100}%`,
    height: `${scaleY * 100}%`,
    left: `${-(crop.x / crop.widthFraction) * 100}%`,
    top: `${-(crop.y / crop.heightFraction) * 100}%`,
  };
};

/** The `object-position` which brings the crop closest to the center under `object-fit: cover`. */
export const cropToCoverObjectPosition = (
  crop: NormalizedSquareCrop,
  imageWidth: number,
  imageHeight: number,
  containerWidth: number,
  containerHeight: number,
): string => {
  const cx = crop.x + crop.widthFraction / 2;
  const cy = crop.y + crop.heightFraction / 2;
  if (imageWidth <= 0 || imageHeight <= 0 || containerWidth <= 0 || containerHeight <= 0) {
    return `${clamp(cx, 0, 1) * 100}% ${clamp(cy, 0, 1) * 100}%`;
  }
  const scale = Math.max(containerWidth / imageWidth, containerHeight / imageHeight);
  const scaledWidth = imageWidth * scale;
  const scaledHeight = imageHeight * scale;
  const overflowX = scaledWidth - containerWidth;
  const overflowY = scaledHeight - containerHeight;
  const posX =
    overflowX > 1e-6 ? clamp((cx * scaledWidth - containerWidth / 2) / overflowX, 0, 1) : 0.5;
  const posY =
    overflowY > 1e-6 ? clamp((cy * scaledHeight - containerHeight / 2) / overflowY, 0, 1) : 0.5;
  return `${posX * 100}% ${posY * 100}%`;
};
