import assert from 'node:assert/strict';
import test from 'node:test';
import type { ComponentReport } from '@boluo/api';
import type { IntlShape } from 'react-intl';
import { toSimpleText } from './entities';

// Message ids are only generated at build time.
const intl = {
  formatMessage: ({ defaultMessage }: { defaultMessage: string }) => defaultMessage,
} as IntlShape;

const component = { entryId: 'hp', scopeId: 'scope', key: 'hp', componentType: 'core/counter' };
const summary = (report: ComponentReport, source = '') =>
  toSimpleText(intl, source, [{ type: 'ComponentReport', start: 0, len: source.length, report }]);

test('component reports have readable summaries without raw commands or invented changes', () => {
  assert.equal(
    summary(
      {
        type: 'Snapshot',
        items: [
          {
            component,
            displayName: '血量',
            payload: { payloadType: 'JSON', schemaVersion: 1, data: { value: 9, max: 20 } },
          },
        ],
      },
      '.st show',
    ),
    '血量: 9 / 20',
  );
  assert.equal(summary({ type: 'Change', items: [component] }, '.st hp-3'), 'State update: hp');
  assert.equal(summary({ type: 'Snapshot', items: [] }, '.st'), 'No components.');
});

test('component report summaries include every change and preview item in order', () => {
  const mp = { ...component, entryId: 'mp', key: 'mp' };
  assert.equal(summary({ type: 'Change', items: [component, mp] }), 'State update: hp, mp');
  assert.equal(
    summary({
      type: 'ChangePreview',
      items: [
        {
          component: { ...component, entryId: null },
          displayName: '血量',
          before: null,
          after: { payloadType: 'JSON', schemaVersion: 1, data: { value: 9 } },
        },
        {
          component: mp,
          displayName: '',
          before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 5 } },
          after: null,
        },
        {
          component: { ...component, entryId: 'san', key: 'san' },
          displayName: '',
          before: { payloadType: 'JSON', schemaVersion: 1, data: { value: 60 } },
          after: { payloadType: 'JSON', schemaVersion: 1, data: { value: null } },
        },
      ],
    }),
    'Preview: 血量: 9\nPreview: mp: Deleted\nPreview: san: ??',
  );
});

test('unknown components and counter versions have an explicit text fallback', () => {
  for (const [componentType, schemaVersion, value] of [
    ['example/text', 1, 9],
    ['core/counter', 2, 9],
    ['core/counter', 1, null],
  ] as const) {
    assert.equal(
      summary({
        type: 'Snapshot',
        items: [
          {
            component: { ...component, entryId: 'entry', key: 'note', componentType },
            displayName: 'Note',
            payload: { payloadType: 'JSON', schemaVersion, data: { text: 'Hello', value } },
          },
        ],
      }),
      'Note: Unsupported component',
    );
  }
});

test('a report below command text is left out of the summary', () => {
  const source = '.st hp-1d6 mp:10';
  assert.equal(
    toSimpleText(intl, source, [
      { type: 'Text', start: 4, len: 3 },
      { type: 'Expr', start: 7, len: 3, node: { type: 'Roll', counter: 1, face: 6 } },
      { type: 'Text', start: 10, len: 6 },
      {
        type: 'ComponentReport',
        start: source.length,
        len: 0,
        report: { type: 'Change', items: [component] },
      },
    ]),
    'hp-🎲 mp:10',
  );
});
