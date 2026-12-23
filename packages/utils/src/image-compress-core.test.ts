/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyCropTransform,
  fitWithin,
  mayBeAnimated,
  normalizeCropArea,
  replaceExtension,
  type TransformableContext2D,
} from './image-compress-core';
import type { ClockwiseQuarterTurns } from './image-crop-geometry';

const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0));

const zeros = (length: number) => new Array<number>(length).fill(0);

const pngChunk = (type: string, length = 0) => [
  ...[24, 16, 8, 0].map((shift) => (length >>> shift) & 0xff),
  ...ascii(type),
  ...zeros(length + 4),
];

const png = (...chunks: number[][]) =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunks.flat()]);

// A 21-byte WebP header: the animation flag lives at byte 20.
const webp = (chunk: string, flags = 0) =>
  new Uint8Array([
    ...ascii('RIFF'),
    ...zeros(4),
    ...ascii('WEBP'),
    ...ascii(chunk),
    ...zeros(4),
    flags,
  ]);

test('detects animated PNG by an acTL chunk before image data', () => {
  assert.equal(mayBeAnimated(png(pngChunk('IHDR', 13), pngChunk('acTL', 8))), true);
  assert.equal(mayBeAnimated(png(pngChunk('IHDR', 13), pngChunk('IDAT', 4))), false);
  assert.equal(
    mayBeAnimated(png(pngChunk('IHDR', 13), pngChunk('IDAT', 4), pngChunk('acTL', 8))),
    false,
  );
});

test('detects animated WebP by the VP8X animation flag', () => {
  assert.equal(mayBeAnimated(webp('VP8X', 0x02)), true);
  assert.equal(mayBeAnimated(webp('VP8X', 0x10)), false);
  assert.equal(mayBeAnimated(webp('VP8 ')), false);
});

test('treats a PNG cut off before its image data as possibly animated', () => {
  assert.equal(mayBeAnimated(png(pngChunk('IHDR', 13))), true);
  assert.equal(mayBeAnimated(png([0, 0, 0])), true);
});

test('treats empty or non-PNG/WebP data as not animated', () => {
  assert.equal(mayBeAnimated(new Uint8Array()), false);

  assert.equal(mayBeAnimated(new Uint8Array([0xff, 0xd8, 0xff])), false);
});

test('fits the longer side within the limit and keeps the aspect ratio', () => {
  assert.deepEqual(fitWithin(4000, 3000, 2560), { width: 2560, height: 1920 });
  assert.deepEqual(fitWithin(1000, 5000, 1024), { width: 205, height: 1024 });
  assert.deepEqual(fitWithin(800, 600, 2560), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(10000, 1, 512), { width: 512, height: 1 });
});

test('replaces the file extension to match the encoded type', () => {
  assert.equal(replaceExtension('photo.JPG', 'image/webp'), 'photo.webp');
  assert.equal(replaceExtension('map.v2.png', 'image/jpeg'), 'map.v2.jpg');
  assert.equal(replaceExtension('noext', 'image/webp'), 'noext.webp');
  assert.equal(replaceExtension('.hidden', 'image/webp'), '.hidden.webp');
  assert.equal(replaceExtension('a.png', 'image/bmp'), 'a.png');
});

type AffineMatrix = [a: number, b: number, c: number, d: number, e: number, f: number];

const createMatrixContext = (): TransformableContext2D & {
  transformPoint: (x: number, y: number) => [number, number];
} => {
  let m: AffineMatrix = [1, 0, 0, 1, 0, 0];
  const multiply = (n: AffineMatrix) => {
    const [a1, b1, c1, d1, e1, f1] = m;
    const [a2, b2, c2, d2, e2, f2] = n;
    m = [
      a1 * a2 + c1 * b2,
      b1 * a2 + d1 * b2,
      a1 * c2 + c1 * d2,
      b1 * c2 + d1 * d2,
      a1 * e2 + c1 * f2 + e1,
      b1 * e2 + d1 * f2 + f1,
    ];
  };
  return {
    scale: (sx, sy) => multiply([sx, 0, 0, sy, 0, 0]),
    translate: (tx, ty) => multiply([1, 0, 0, 1, tx, ty]),
    rotate: (angle) => {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      multiply([cos, sin, -sin, cos, 0, 0]);
    },
    transformPoint: (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]],
  };
};

test('normalizes out-of-bounds crop areas in rotated space', () => {
  assert.deepEqual(
    normalizeCropArea(400, 200, { x: -10, y: 150, width: 500, height: 400, quarterTurns: 1 }),
    { x: 0, y: 150, width: 200, height: 250, quarterTurns: 1 },
  );
  assert.deepEqual(
    normalizeCropArea(300, 200, { x: 500, y: 500, width: 0, height: -5, quarterTurns: 0 }),
    { x: 299, y: 199, width: 1, height: 1, quarterTurns: 0 },
  );
});

test('applyCropTransform maps source corners to the exact target crop corners for all 90-degree turns', () => {
  const sourceWidth = 400;
  const sourceHeight = 200;
  const targetW = 100;
  const targetH = 100;

  const cases: Array<{
    quarterTurns: ClockwiseQuarterTurns;
    crop: { x: number; y: number; width: number; height: number };
    sourceAtTargetTopLeft: [number, number];
    sourceAtTargetBottomRight: [number, number];
  }> = [
    {
      quarterTurns: 0,
      crop: { x: 100, y: 50, width: 100, height: 100 },
      sourceAtTargetTopLeft: [100, 50],
      sourceAtTargetBottomRight: [200, 150],
    },
    {
      quarterTurns: 1,
      crop: { x: 50, y: 100, width: 100, height: 100 },
      sourceAtTargetTopLeft: [100, 150],
      sourceAtTargetBottomRight: [200, 50],
    },
    {
      quarterTurns: 2,
      crop: { x: 100, y: 50, width: 100, height: 100 },
      sourceAtTargetTopLeft: [300, 150],
      sourceAtTargetBottomRight: [200, 50],
    },
    {
      quarterTurns: 3,
      crop: { x: 50, y: 100, width: 100, height: 100 },
      sourceAtTargetTopLeft: [300, 50],
      sourceAtTargetBottomRight: [200, 150],
    },
  ];

  for (const c of cases) {
    const ctx = createMatrixContext();
    applyCropTransform(
      ctx,
      sourceWidth,
      sourceHeight,
      { ...c.crop, quarterTurns: c.quarterTurns },
      targetW,
      targetH,
    );
    const tl = ctx.transformPoint(...c.sourceAtTargetTopLeft);
    const br = ctx.transformPoint(...c.sourceAtTargetBottomRight);
    assert.ok(
      Math.abs(tl[0]) < 1e-6 && Math.abs(tl[1]) < 1e-6,
      `turns=${c.quarterTurns} tl=${JSON.stringify(tl)}`,
    );
    assert.ok(
      Math.abs(br[0] - targetW) < 1e-6 && Math.abs(br[1] - targetH) < 1e-6,
      `turns=${c.quarterTurns} br=${JSON.stringify(br)}`,
    );
  }
});
