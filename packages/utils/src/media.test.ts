import assert from 'node:assert/strict';
import test from 'node:test';
import { getThumbnailUrl } from './media';

const mediaUrl = 'https://media.example.com';
const thumbnailUrl = 'https://thumbs.example.com';

test('uses the thumbnail service when it is configured', () => {
  assert.equal(
    getThumbnailUrl({ mediaUrl, thumbnailUrl }, 'id', 'small'),
    'https://thumbs.example.com/small/id',
  );
});

test('falls back to the original without a thumbnail service', () => {
  assert.equal(
    getThumbnailUrl({ mediaUrl, thumbnailUrl: null }, 'id', 'small'),
    'https://media.example.com/id',
  );
});

test('has no URL before settings are loaded', () => {
  assert.equal(getThumbnailUrl(undefined, 'id', 'small'), null);
});
