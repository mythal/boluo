import { createExecutionContext } from 'cloudflare:test';
import { env, exports } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import thumbs from '../src/index';

const worker = exports.default;
const ORIGIN = 'https://thumbs.example.com';

const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  ),
  (char) => char.charCodeAt(0),
);

const fetchManually = (path: string, init?: RequestInit) =>
  worker.fetch(ORIGIN + path, { redirect: 'manual', ...init });

describe('thumbnail worker', () => {
  let mediaId: string;

  beforeEach(() => {
    mediaId = crypto.randomUUID();
  });

  it.each(['/', '/medium/3e98ead0-fcda-11ee-80b6-08fef1be550e', '/small/not-a-media-id'])(
    'does not serve %s',
    async (path) => {
      expect((await fetchManually(path)).status).toBe(404);
    },
  );

  it('rejects other methods', async () => {
    const response = await fetchManually(`/small/${mediaId}`, { method: 'POST' });
    expect(response.status).toBe(405);
  });

  it('serves a media that appears after it was reported missing', async () => {
    const missing = await fetchManually(`/small/${mediaId}`);
    expect(missing.status).toBe(404);
    expect(missing.headers.get('Cache-Control')).toBe('no-store');

    await env.MEDIA.put(mediaId, PNG);
    const found = await fetchManually(`/small/${mediaId}`);
    expect(found.status).toBe(200);
    await found.arrayBuffer();
  });

  it('generates a cacheable WebP and stores it', async () => {
    await env.MEDIA.put(mediaId, PNG);
    const response = await fetchManually(`/small/${mediaId}`);
    const body = new Uint8Array(await response.arrayBuffer());

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/webp');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(response.headers.get('Cache-Control')).toContain('immutable');
    expect(new TextDecoder().decode(body.subarray(8, 12))).toBe('WEBP');
    await expect.poll(() => env.THUMBNAILS.head(`small/${mediaId}`)).not.toBeNull();
  });

  it('serves a stored thumbnail without reading the original', async () => {
    await env.THUMBNAILS.put(`large/${mediaId}`, 'stored');
    const response = await fetchManually(`/large/${mediaId}`);
    expect(await response.text()).toBe('stored');
  });

  it('redirects to the original without caching when it cannot be transformed', async () => {
    await env.MEDIA.put(mediaId, 'not an image');
    const response = await fetchManually(`/small/${mediaId}`);

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(`${env.MEDIA_URL}/${mediaId}`);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await env.THUMBNAILS.head(`small/${mediaId}`)).toBeNull();
  });

  it('redirects to the original when the thumbnail bucket cannot be read', async () => {
    const brokenEnv = {
      ...env,
      THUMBNAILS: { get: () => Promise.reject(new Error('R2 is unavailable')) },
    } as unknown as Env;
    const response = await thumbs.fetch(
      new Request(`${ORIGIN}/small/${mediaId}`),
      brokenEnv,
      createExecutionContext(),
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(`${env.MEDIA_URL}/${mediaId}`);
  });

  it('answers HEAD without a body', async () => {
    await env.MEDIA.put(mediaId, PNG);
    const response = await fetchManually(`/small/${mediaId}`, { method: 'HEAD' });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
  });
});
