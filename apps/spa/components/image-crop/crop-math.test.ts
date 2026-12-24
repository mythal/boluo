import assert from 'node:assert/strict';
import test from 'node:test';
import { applyCropTransform } from '@boluo/utils/image-compress-core';
import {
  clampCropCamera,
  computeCropFrameSize,
  computeImageCropArea,
  computeImageRenderLayout,
  computeMaxZoom,
  type CropCamera,
  CROP_ASPECT_RATIO,
  INITIAL_CROP_CAMERA,
  panCropCamera,
  rotateCropCamera,
  sliderProgressToZoom,
  zoomCropCameraAtPoint,
  zoomToSliderProgress,
} from './crop-math';

const assertClose = (actual: number, expected: number, eps = 1e-6) => {
  assert.ok(Math.abs(actual - expected) <= eps, `expected ${actual} ≈ ${expected}`);
};

test('initial cover crop centers 1:1 avatar and 3:4 portrait without leaving bounds', () => {
  const avatarCrop = computeImageCropArea(
    INITIAL_CROP_CAMERA,
    { width: 1600, height: 800 },
    CROP_ASPECT_RATIO.avatar,
  );
  assert.deepEqual(avatarCrop, { x: 400, y: 0, width: 800, height: 800, quarterTurns: 0 });

  const portraitCrop = computeImageCropArea(
    INITIAL_CROP_CAMERA,
    { width: 1600, height: 800 },
    CROP_ASPECT_RATIO.portrait,
  );
  assert.deepEqual(portraitCrop, { x: 500, y: 0, width: 600, height: 800, quarterTurns: 0 });

  const tallPortraitCrop = computeImageCropArea(
    INITIAL_CROP_CAMERA,
    { width: 600, height: 1200 },
    CROP_ASPECT_RATIO.portrait,
  );
  assert.deepEqual(tallPortraitCrop, { x: 0, y: 200, width: 600, height: 800, quarterTurns: 0 });
});

test('panning moves the image 1:1 with cursor drag and clamps strictly inside image bounds', () => {
  const natural = { width: 1600, height: 800 };
  const frameWidth = 200;
  const initialCrop = computeImageCropArea(INITIAL_CROP_CAMERA, natural, CROP_ASPECT_RATIO.avatar);
  const imagePxPerCssPx = initialCrop.width / frameWidth;
  const dragRightPx = 50;

  const panned = panCropCamera(
    INITIAL_CROP_CAMERA,
    natural,
    CROP_ASPECT_RATIO.avatar,
    frameWidth,
    dragRightPx,
    0,
  );
  const crop = computeImageCropArea(panned, natural, CROP_ASPECT_RATIO.avatar);
  assertClose(crop.x, initialCrop.x - dragRightPx * imagePxPerCssPx);
  assertClose(crop.y, 0);

  const clamped = panCropCamera(
    INITIAL_CROP_CAMERA,
    natural,
    CROP_ASPECT_RATIO.avatar,
    frameWidth,
    10000,
    10000,
  );
  const clampedCrop = computeImageCropArea(clamped, natural, CROP_ASPECT_RATIO.avatar);
  assertClose(clampedCrop.x, 0);
  assertClose(clampedCrop.y, 0);
});

test('zooming around a focal point keeps the image pixel under that point fixed', () => {
  const natural = { width: 1000, height: 1000 };
  const frameWidth = 200;
  const offsetX = 50;
  const offsetY = -25;
  const imagePixelUnderFocalPoint = (camera: CropCamera) => {
    const crop = computeImageCropArea(camera, natural, CROP_ASPECT_RATIO.avatar);
    const imagePxPerCssPx = crop.width / frameWidth;
    return {
      x: crop.x + crop.width / 2 + offsetX * imagePxPerCssPx,
      y: crop.y + crop.height / 2 + offsetY * imagePxPerCssPx,
    };
  };

  const zoomed = zoomCropCameraAtPoint(
    INITIAL_CROP_CAMERA,
    natural,
    CROP_ASPECT_RATIO.avatar,
    frameWidth,
    2,
    offsetX,
    offsetY,
  );
  assert.equal(zoomed.zoom, 2);
  const before = imagePixelUnderFocalPoint(INITIAL_CROP_CAMERA);
  const after = imagePixelUnderFocalPoint(zoomed);
  assertClose(after.x, before.x);
  assertClose(after.y, before.y);
});

test('90-degree rotations preserve the viewed subject center and return to origin after 4 turns', () => {
  const natural = { width: 1000, height: 1000 };
  const start = clampCropCamera(
    { centerX: 0.7, centerY: 0.3, zoom: 2, quarterTurns: 0 },
    natural,
    CROP_ASPECT_RATIO.avatar,
  );
  const cw1 = rotateCropCamera(start, natural, CROP_ASPECT_RATIO.avatar, 'cw');
  assert.equal(cw1.quarterTurns, 1);
  assertClose(cw1.centerX, 0.7);
  assertClose(cw1.centerY, 0.7);

  const ccwBack = rotateCropCamera(cw1, natural, CROP_ASPECT_RATIO.avatar, 'ccw');
  assert.equal(ccwBack.quarterTurns, 0);
  assertClose(ccwBack.centerX, start.centerX);
  assertClose(ccwBack.centerY, start.centerY);

  let cur = start;
  for (let i = 0; i < 4; i++) {
    cur = rotateCropCamera(cur, natural, CROP_ASPECT_RATIO.avatar, 'cw');
  }
  assert.equal(cur.quarterTurns, 0);
  assertClose(cur.centerX, start.centerX);
  assertClose(cur.centerY, start.centerY);
});

test('render layout matches crop frame dimensions and logarithmic slider round-trips zoom', () => {
  const natural = { width: 1200, height: 800 };
  const frameSize = computeCropFrameSize(400, 320, CROP_ASPECT_RATIO.portrait, 16);
  assertClose(frameSize.width / frameSize.height, CROP_ASPECT_RATIO.portrait);

  const layout = computeImageRenderLayout(
    INITIAL_CROP_CAMERA,
    natural,
    CROP_ASPECT_RATIO.portrait,
    frameSize,
  );
  assertClose(layout.unrotatedHeightPx, frameSize.height);
  assertClose(layout.centerOffsetXPx, 0);
  assertClose(layout.centerOffsetYPx, 0);

  const maxZoom = computeMaxZoom(natural);
  for (const zoom of [1, 1.5, 2.75, maxZoom]) {
    const progress = zoomToSliderProgress(zoom, maxZoom);
    assertClose(sliderProgressToZoom(progress, maxZoom), zoom, 1e-5);
  }
});

test('the encoder puts each source pixel where the preview shows it, at every rotation', () => {
  const natural = { width: 1200, height: 800 };
  const aspect = CROP_ASPECT_RATIO.portrait;
  const frameSize = { width: 150, height: 200 };
  const sourcePoints = [
    { x: 0, y: 0 },
    { x: 1200, y: 0 },
    { x: 300, y: 650 },
  ];

  for (const quarterTurns of [0, 1, 2, 3] as const) {
    const camera = clampCropCamera(
      { centerX: 0.4, centerY: 0.7, zoom: 1.5, quarterTurns },
      natural,
      aspect,
    );

    const layout = computeImageRenderLayout(camera, natural, aspect, frameSize);
    const angle = (layout.clockwiseDegrees * Math.PI) / 180;
    const inPreview = ({ x, y }: { x: number; y: number }) => {
      const fromCenterX = (x / natural.width - 0.5) * layout.unrotatedWidthPx;
      const fromCenterY = (y / natural.height - 0.5) * layout.unrotatedHeightPx;
      return {
        x:
          frameSize.width / 2 +
          layout.centerOffsetXPx +
          fromCenterX * Math.cos(angle) -
          fromCenterY * Math.sin(angle),
        y:
          frameSize.height / 2 +
          layout.centerOffsetYPx +
          fromCenterX * Math.sin(angle) +
          fromCenterY * Math.cos(angle),
      };
    };

    const operations: Array<(point: { x: number; y: number }) => { x: number; y: number }> = [];
    applyCropTransform(
      {
        scale: (sx, sy) => operations.push(({ x, y }) => ({ x: x * sx, y: y * sy })),
        translate: (tx, ty) => operations.push(({ x, y }) => ({ x: x + tx, y: y + ty })),
        rotate: (radians) =>
          operations.push(({ x, y }) => ({
            x: x * Math.cos(radians) - y * Math.sin(radians),
            y: x * Math.sin(radians) + y * Math.cos(radians),
          })),
      },
      natural.width,
      natural.height,
      computeImageCropArea(camera, natural, aspect),
      frameSize.width,
      frameSize.height,
    );
    const inEncodedImage = (point: { x: number; y: number }) =>
      operations.reduceRight((current, operation) => operation(current), point);

    for (const point of sourcePoints) {
      assertClose(inEncodedImage(point).x, inPreview(point).x);
      assertClose(inEncodedImage(point).y, inPreview(point).y);
    }
  }
});
