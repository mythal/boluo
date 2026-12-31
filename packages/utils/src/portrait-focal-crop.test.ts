import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  analyzePortraitRgba,
  cropToCoverObjectPosition,
  cropToImgStyle,
  type NormalizedSquareCrop,
} from './portrait-focal-crop';

type Rgba = [number, number, number, number];

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const WIDTH = 60;
const HEIGHT = 80;
const TRANSPARENT: Rgba = [0, 0, 0, 0];

const paintRect = (
  data: Uint8ClampedArray,
  { left, top, right, bottom }: Rect,
  colorAt: (x: number, y: number) => Rgba,
) => {
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      data.set(colorAt(x, y), (y * WIDTH + x) * 4);
    }
  }
};

const makeCanvas = (background: Rgba): Uint8ClampedArray => {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  paintRect(data, { left: 0, top: 0, right: WIDTH, bottom: HEIGHT }, () => background);
  return data;
};

const checkerboard =
  (colorA: Rgba, colorB: Rgba) =>
  (x: number, y: number): Rgba =>
    (x + y) % 2 === 0 ? colorA : colorB;

const faceTexture = checkerboard([235, 195, 170, 255], [40, 25, 20, 255]);
const clothTexture = checkerboard([120, 120, 150, 255], [50, 50, 70, 255]);

const assertCropCenterInside = (crop: NormalizedSquareCrop, rect: Rect) => {
  const x = (crop.x + crop.widthFraction / 2) * WIDTH;
  const y = (crop.y + crop.heightFraction / 2) * HEIGHT;
  assert.ok(
    x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom,
    `expected crop center (${x}, ${y}) inside ${JSON.stringify(rect)}`,
  );
};

describe('portrait-focal-crop', () => {
  it('centers on a detailed face rather than on detailed clothing below it', () => {
    const face = { left: 28, top: 10, right: 44, bottom: 26 };
    const hem = { left: 20, top: 58, right: 36, bottom: 74 };
    const data = makeCanvas([30, 35, 45, 255]);
    paintRect(data, face, faceTexture);
    paintRect(data, hem, clothTexture);

    assertCropCenterInside(analyzePortraitRgba(data, WIDTH, HEIGHT), face);
  });

  it('looks for the face at the top of the opaque subject, not of the canvas', () => {
    const subject = { left: 18, top: 36, right: 42, bottom: 78 };
    const head = { left: 24, top: 38, right: 36, bottom: 50 };
    const data = makeCanvas(TRANSPARENT);
    paintRect(data, subject, () => [70, 80, 110, 255]);
    paintRect(data, head, faceTexture);

    assertCropCenterInside(analyzePortraitRgba(data, WIDTH, HEIGHT), head);
  });

  it('converts normalized square crop to exact percentage CSS image offsets', () => {
    const style = cropToImgStyle({
      x: 0.25,
      y: 0.1,
      widthFraction: 0.5,
      heightFraction: 0.375,
    });
    assert.equal(style.width, '200%');
    assert.equal(style.left, '-50%');
    assert.equal(style.height, `${(1 / 0.375) * 100}%`);
    assert.equal(style.top, `${-(0.1 / 0.375) * 100}%`);
  });

  describe('in a container of 180x72', () => {
    const container = [180, 72] as const;

    it('centers the focal point', () => {
      const crop = { x: 0.25, y: 0.12, widthFraction: 0.5, heightFraction: 0.2 };
      const scaledHeight = 270;
      const focalY = 0.22 * scaledHeight;
      const hiddenAbove = focalY - 72 / 2;
      assert.equal(
        cropToCoverObjectPosition(crop, 600, 900, ...container),
        `50% ${(hiddenAbove / (scaledHeight - 72)) * 100}%`,
      );
    });

    it('leaves no gap when the focal point is near an edge', () => {
      const crop = { x: 0.25, y: 0, widthFraction: 0.5, heightFraction: 0.1 };
      assert.equal(cropToCoverObjectPosition(crop, 600, 900, ...container), '50% 0%');
    });

    it('moves a wide image horizontally only', () => {
      const crop = { x: 0.4, y: 0.1, widthFraction: 0.2, heightFraction: 0.5 };
      assert.equal(cropToCoverObjectPosition(crop, 1200, 200, ...container), '50% 50%');
    });
  });
});
