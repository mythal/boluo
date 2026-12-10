import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiError } from '@boluo/api';
import { blockingError } from './queryError';

const unavailable = { code: 'SERVICE_UNAVAILABLE' } as ApiError;
const notFound = { code: 'NOT_FOUND' } as ApiError;

test('blocks on any error before data loads', () => {
  assert.equal(blockingError({ data: undefined, error: unavailable }), unavailable);
});

test('keeps loaded data when a refresh fails for now', () => {
  assert.equal(blockingError({ data: {}, error: unavailable }), null);
  // A loaded `null`, such as not being a member, is still data.
  assert.equal(blockingError({ data: null, error: unavailable }), null);
});

test('blocks on final errors even with loaded data', () => {
  assert.equal(blockingError({ data: {}, error: notFound }), notFound);
});
