import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { isBrowserSupported } from './browser';

const isSupportedWith = (globals: object): unknown =>
  runInNewContext(`(${isBrowserSupported.toString()})()`, globals);

const css = (features: { registerProperty?: boolean; subgrid?: boolean }) => ({
  CSS: {
    supports: (_: string, value: string) => value === 'subgrid' && features.subgrid === true,
    ...(features.registerProperty ? { registerProperty: () => {} } : {}),
  },
});

test('isBrowserSupported runs from its source text', () => {
  assert.equal(isSupportedWith(css({ registerProperty: true, subgrid: true })), true);
});

test('isBrowserSupported rejects Safari before 16.4 and Firefox before 128', () => {
  assert.equal(isSupportedWith(css({ subgrid: true })), false);
});

test('isBrowserSupported rejects Chrome before 117', () => {
  assert.equal(isSupportedWith(css({ registerProperty: true })), false);
});

test('isBrowserSupported rejects browsers without the CSS object', () => {
  assert.equal(isSupportedWith({}), false);
});
