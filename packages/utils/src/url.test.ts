import assert from 'node:assert/strict';
import test from 'node:test';
import { readableUrl } from './url';

test('encoded text becomes readable in the path, query and fragment', () => {
  assert.equal(
    readableUrl(
      'https://zh.wikipedia.org/wiki/%E5%85%8B%E8%8B%8F%E9%B2%81%E7%A5%9E%E8%AF%9D?q=%e9%aa%b0#%F0%9F%8E%B2',
    ),
    'https://zh.wikipedia.org/wiki/克苏鲁神话?q=骰#🎲',
  );
  assert.equal(
    readableUrl('https://a.example/Ti%E1%BA%BFng_caf%C3%A9'),
    'https://a.example/Tiếng_café',
  );
  assert.equal(readableUrl('https://a.example/cafe%CC%81'), 'https://a.example/cafe\u0301');
});

test('what could mislead or break the address stays encoded', () => {
  for (const url of [
    'https://a.example/%2F%3F%23%26%3D%40%3A%25',
    'https://a.example/a%20b%00%0A%7F%41',
    'https://a.example/%C2%85%C2%A0%E3%80%80%E2%80%A8',
    'https://a.example/%E2%80%AE%E2%81%A6%E2%80%8F%D8%9C',
    'https://a.example/%D7%90%D8%A7',
    'https://a.example/%E2%80%8B%E2%81%A0%EF%BB%BF%E3%85%A4%E2%A0%80%EF%B8%8F',
    'https://a.example/%CC%B8x',
    'https://a.example/%E5%85/%FF%C0%AF%ED%A0%80%F4%90%80%80%E',
  ]) {
    assert.equal(readableUrl(url), url);
  }
});

test('valid text next to malformed text is still readable', () => {
  assert.equal(readableUrl('https://a.example/%E5%85%8B%E8%8B'), 'https://a.example/克%E8%8B');
});

test('the host and other schemes are not changed', () => {
  for (const url of [
    'https://%E5%85%8B.example/',
    'https://%E5%85%8B@a.example',
    'https://xn--fiq228c.example/',
    'mailto:%E5%85%8B@a.example',
  ]) {
    assert.equal(readableUrl(url), url);
  }
});
