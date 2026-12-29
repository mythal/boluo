import assert from 'node:assert/strict';
import test from 'node:test';
import type { ComponentReportEntity } from '@boluo/api';
import { stateChangeOfRow } from './pureComponentChange';

type RowMessage = Parameters<typeof stateChangeOfRow>[0];

const baseMessage = {
  mediaId: null,
  optimisticMedia: undefined,
  whisperToUsers: null,
  isAction: false,
};

const changeEntity = (start: number, len: number): ComponentReportEntity => ({
  start,
  len,
  report: {
    type: 'Change',
    items: [{ entryId: 'e1', scopeId: 's1', key: 'hp', componentType: 'core/counter' }],
  },
});

test('detects a pure ComponentReport(Change) message', () => {
  const report = changeEntity(0, 9);
  const message: RowMessage = {
    ...baseMessage,
    text: '.st hp-15',
    entities: [{ type: 'ComponentReport', ...report }],
  };
  assert.deepEqual(stateChangeOfRow(message), {
    type: 'ComponentReport',
    ...report,
  });
});

test('ignores pure change detection when surrounding text, media, whisper, or action exist', () => {
  const report = changeEntity(3, 9);
  const withProse: RowMessage = {
    ...baseMessage,
    text: 'hit .st hp-15',
    entities: [
      { type: 'Text', start: 0, len: 4 },
      { type: 'ComponentReport', ...report },
    ],
  };
  assert.equal(stateChangeOfRow(withProse), null);

  const pure: RowMessage = {
    ...baseMessage,
    text: '.st hp-15',
    entities: [{ type: 'ComponentReport', ...changeEntity(0, 9) }],
  };
  assert.equal(stateChangeOfRow({ ...pure, mediaId: 'img-1' }), null);
  assert.equal(stateChangeOfRow({ ...pure, whisperToUsers: ['u1'] }), null);
  assert.equal(stateChangeOfRow({ ...pure, isAction: true }), null);
});
