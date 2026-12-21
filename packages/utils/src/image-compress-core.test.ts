/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { fitWithin, mayBeAnimated, replaceExtension } from './image-compress-core';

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
