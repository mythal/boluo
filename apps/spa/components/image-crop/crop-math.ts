import {
  getRotatedDimensions,
  type ImageCropArea,
  type ClockwiseQuarterTurns,
} from '@boluo/utils/image-crop-geometry';
import { clamp } from '@boluo/utils/number';

export type ImageCropPurpose = 'avatar' | 'portrait';

export interface ImageDimensions {
  width: number;
  height: number;
}

/**
 * The center is a 0-1 fraction of the rotated image, and zoom 1 is the largest
 * crop that fits. Pass hand-built values through `clampCropCamera`.
 */
export interface CropCamera {
  centerX: number;
  centerY: number;
  zoom: number;
  quarterTurns: ClockwiseQuarterTurns;
}

export interface ImageRenderLayout {
  unrotatedWidthPx: number;
  unrotatedHeightPx: number;
  centerOffsetXPx: number;
  centerOffsetYPx: number;
  clockwiseDegrees: number;
}

export const CROP_ASPECT_RATIO: Record<ImageCropPurpose, number> = {
  avatar: 1,
  portrait: 3 / 4,
};

export const INITIAL_CROP_CAMERA: CropCamera = {
  centerX: 0.5,
  centerY: 0.5,
  zoom: 1,
  quarterTurns: 0,
};

const LOWEST_MAX_ZOOM = 3;
const HIGHEST_MAX_ZOOM = 8;
const MIN_VISIBLE_SPAN_PX = 128;

const getRotatedImageSize = (natural: ImageDimensions, quarterTurns: ClockwiseQuarterTurns) =>
  getRotatedDimensions(natural.width, natural.height, quarterTurns);

export const computeMaxZoom = (natural: ImageDimensions): number =>
  clamp(
    Math.max(natural.width, natural.height) / MIN_VISIBLE_SPAN_PX,
    LOWEST_MAX_ZOOM,
    HIGHEST_MAX_ZOOM,
  );

const largestRectWithAspect = (box: ImageDimensions, aspect: number): ImageDimensions => {
  if (box.width / box.height >= aspect) {
    return { width: box.height * aspect, height: box.height };
  }
  return { width: box.width, height: box.width / aspect };
};

export const clampCropCamera = (
  camera: CropCamera,
  natural: ImageDimensions,
  aspect: number,
): CropCamera => {
  const rotated = getRotatedImageSize(natural, camera.quarterTurns);
  const zoom = clamp(camera.zoom, 1, computeMaxZoom(natural));
  const base = largestRectWithAspect(rotated, aspect);
  const halfW = Math.min(0.5, base.width / zoom / rotated.width / 2);
  const halfH = Math.min(0.5, base.height / zoom / rotated.height / 2);
  return {
    centerX: clamp(camera.centerX, halfW, 1 - halfW),
    centerY: clamp(camera.centerY, halfH, 1 - halfH),
    zoom,
    quarterTurns: camera.quarterTurns,
  };
};

export const CAMERA_EPSILON = 1e-4;

export const isDefaultCropCamera = (camera: CropCamera): boolean =>
  camera.quarterTurns === 0 &&
  Math.abs(camera.zoom - 1) < CAMERA_EPSILON &&
  Math.abs(camera.centerX - 0.5) < CAMERA_EPSILON &&
  Math.abs(camera.centerY - 0.5) < CAMERA_EPSILON;

export const computeCropFrameSize = (
  stageWidth: number,
  stageHeight: number,
  aspect: number,
  inset: number,
): ImageDimensions => {
  return largestRectWithAspect(
    {
      width: Math.max(1, stageWidth - inset * 2),
      height: Math.max(1, stageHeight - inset * 2),
    },
    aspect,
  );
};

export const computeImageCropArea = (
  camera: CropCamera,
  natural: ImageDimensions,
  aspect: number,
): ImageCropArea => {
  const rotated = getRotatedImageSize(natural, camera.quarterTurns);
  const base = largestRectWithAspect(rotated, aspect);
  const width = base.width / camera.zoom;
  const height = base.height / camera.zoom;
  return {
    x: camera.centerX * rotated.width - width / 2,
    y: camera.centerY * rotated.height - height / 2,
    width,
    height,
    quarterTurns: camera.quarterTurns,
  };
};

export const computeImageRenderLayout = (
  camera: CropCamera,
  natural: ImageDimensions,
  aspect: number,
  frameSize: ImageDimensions,
): ImageRenderLayout => {
  const cropArea = computeImageCropArea(camera, natural, aspect);
  const rotated = getRotatedImageSize(natural, camera.quarterTurns);
  const displayScale = frameSize.width / cropArea.width;
  return {
    unrotatedWidthPx: natural.width * displayScale,
    unrotatedHeightPx: natural.height * displayScale,
    centerOffsetXPx: (0.5 - camera.centerX) * rotated.width * displayScale,
    centerOffsetYPx: (0.5 - camera.centerY) * rotated.height * displayScale,
    clockwiseDegrees: camera.quarterTurns * 90,
  };
};

export const panCropCamera = (
  camera: CropCamera,
  natural: ImageDimensions,
  aspect: number,
  frameWidth: number,
  deltaX: number,
  deltaY: number,
): CropCamera => {
  const rotated = getRotatedImageSize(natural, camera.quarterTurns);
  const base = largestRectWithAspect(rotated, aspect);
  const displayScale = frameWidth / (base.width / camera.zoom);
  const nextCenterX = camera.centerX - deltaX / (rotated.width * displayScale);
  const nextCenterY = camera.centerY - deltaY / (rotated.height * displayScale);
  return clampCropCamera(
    { ...camera, centerX: nextCenterX, centerY: nextCenterY },
    natural,
    aspect,
  );
};

export const zoomCropCameraAtPoint = (
  camera: CropCamera,
  natural: ImageDimensions,
  aspect: number,
  frameWidth: number,
  nextZoom: number,
  offsetFromCenterX: number,
  offsetFromCenterY: number,
): CropCamera => {
  const rotated = getRotatedImageSize(natural, camera.quarterTurns);
  const base = largestRectWithAspect(rotated, aspect);
  const resolvedZoom = clamp(nextZoom, 1, computeMaxZoom(natural));
  const oldScale = frameWidth / (base.width / camera.zoom);
  const newScale = frameWidth / (base.width / resolvedZoom);

  const focalX = camera.centerX + offsetFromCenterX / (rotated.width * oldScale);
  const focalY = camera.centerY + offsetFromCenterY / (rotated.height * oldScale);
  const nextCenterX = focalX - offsetFromCenterX / (rotated.width * newScale);
  const nextCenterY = focalY - offsetFromCenterY / (rotated.height * newScale);

  return clampCropCamera(
    { ...camera, zoom: resolvedZoom, centerX: nextCenterX, centerY: nextCenterY },
    natural,
    aspect,
  );
};

export const rotateCropCamera = (
  camera: CropCamera,
  natural: ImageDimensions,
  aspect: number,
  direction: 'cw' | 'ccw',
): CropCamera => {
  const delta = direction === 'cw' ? 1 : 3;
  const nextTurns = ((camera.quarterTurns + delta) % 4) as ClockwiseQuarterTurns;
  const nextCenterX = direction === 'cw' ? 1 - camera.centerY : camera.centerY;
  const nextCenterY = direction === 'cw' ? camera.centerX : 1 - camera.centerX;
  return clampCropCamera(
    {
      ...camera,
      quarterTurns: nextTurns,
      centerX: nextCenterX,
      centerY: nextCenterY,
    },
    natural,
    aspect,
  );
};

export const zoomToSliderProgress = (zoom: number, maxZoom: number): number => {
  if (maxZoom <= 1) return 0;
  return clamp(Math.log(clamp(zoom, 1, maxZoom)) / Math.log(maxZoom), 0, 1);
};

export const sliderProgressToZoom = (progress: number, maxZoom: number): number => {
  if (maxZoom <= 1) return 1;
  return Math.pow(maxZoom, clamp(progress, 0, 1));
};
