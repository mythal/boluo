import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveTrustedNextUrl } from './next-url';

const site = 'https://site.boluochat.com';

test('allows pages of the site', () => {
  assert.equal(
    resolveTrustedNextUrl('/account/verify-email', site),
    `${site}/account/verify-email`,
  );
  assert.equal(resolveTrustedNextUrl(`${site}/space/create`, site), `${site}/space/create`);
});

test('keeps the query of a forum login', () => {
  const next = '/api/users/discourse/start?sso=bm9uY2U%3D&sig=0a1b';
  assert.equal(resolveTrustedNextUrl(next, site), site + next);
});

test('allows the forum', () => {
  assert.equal(
    resolveTrustedNextUrl('https://zh.mythal.net/t/1', site),
    'https://zh.mythal.net/t/1',
  );
});

test('rejects scripts and other sites', () => {
  for (const next of [
    'javascript:alert(1)',
    ' java\nscript:alert(1)',
    'data:text/html,hi',
    `blob:${site}/0`,
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'https://zh.mythal.net.evil.example',
    'https://zh.mythal.net@evil.example',
    'http://zh.mythal.net',
    'http://[',
  ]) {
    assert.equal(resolveTrustedNextUrl(next, site), null, next);
  }
});

test('ignores a missing parameter', () => {
  assert.equal(resolveTrustedNextUrl(null, site), null);
  assert.equal(resolveTrustedNextUrl(' ', site), null);
});
