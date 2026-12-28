import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from '@boluo/interpreter';
import type { IntlShape } from 'react-intl';
import { searchResultText } from './search-result-text';

const intl = {
  formatMessage: ({ defaultMessage }: { defaultMessage: string }) => defaultMessage,
} as IntlShape;

const show = (source: string, keyword: string, name = 'KP'): string => {
  const { text, entities } = parse(source);
  return searchResultText(intl, { text, entities, seed: [1, 2, 3, 4], name }, keyword);
};

test('commands and markup are left out like in the chat', () => {
  assert.equal(show('.as KP; 铁皮柜的锁', '铁皮柜'), '铁皮柜的锁');
  assert.equal(show('锁 **坏了** `x`', '锁'), '锁 坏了 x');
  assert.equal(show('见 [地图](https://a.example/map)', '见'), '见 地图');
});

test('rolls show their results', () => {
  assert.match(show('撬锁 {1d20} 结束', '撬锁'), /^撬锁 1d20=\d+ 结束$/);
});

test('a state change keeps its command', () => {
  const source = '.as KP; .st hp-2';
  const start = source.indexOf('.st');
  const component = { entryId: 'hp', scopeId: 's', key: 'hp', componentType: 'core/counter' };
  const text = searchResultText(
    intl,
    {
      text: source,
      name: 'KP',
      seed: [0, 0, 0, 0],
      entities: [
        {
          type: 'ComponentReport',
          start,
          len: source.length - start,
          report: { type: 'Change', items: [component] },
        },
      ],
    },
    'hp',
  );
  assert.equal(text, '.st hp-2');
});

test('the source is shown if the match would not be visible otherwise', () => {
  assert.equal(show('.as KP; 铁皮柜的锁', 'as'), '.as KP; 铁皮柜的锁');
  assert.equal(
    show('见 [地图](https://a.example/map)', 'example'),
    '见 [地图](https://a.example/map)',
  );
});

test('words may match in the name and the text', () => {
  assert.equal(show('.as KP; 铁皮柜的锁', 'kp 铁皮柜'), '铁皮柜的锁');
});

test('a whisper that the reader may not see has no text', () => {
  assert.equal(
    searchResultText(intl, { text: '', entities: [], seed: [0, 0, 0, 0], name: 'KP' }, 'kp'),
    '',
  );
});
