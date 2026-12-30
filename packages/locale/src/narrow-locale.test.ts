import assert from 'node:assert/strict';
import test from 'node:test';
import { narrowLocale } from './index';

const cases = {
  en: ['en', 'en-GB', 'EN-us'],
  ja: ['ja', 'ja-JP'],
  'zh-CN': ['zh', 'zh-CN', 'zh-SG', 'zh-Hans', 'zh-Hans-HK'],
  'zh-TW': ['zh-TW', 'zh-HK', 'zh-MO', 'zh-Hant', 'zh-Hant-HK'],
};

for (const [expected, tags] of Object.entries(cases)) {
  test(`narrowLocale resolves to ${expected}`, () => {
    for (const tag of tags) assert.equal(narrowLocale(tag), expected, tag);
  });
}

test('narrowLocale rejects other languages and invalid tags', () => {
  for (const tag of ['ko-KR', '*', '', 'zh_CN']) assert.equal(narrowLocale(tag), null, tag);
});
