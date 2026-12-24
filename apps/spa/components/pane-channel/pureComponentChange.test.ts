import assert from 'node:assert/strict';
import test from 'node:test';
import type { ComponentReportEntity } from '@boluo/api';
import type { ParseResult } from '@boluo/interpreter';
import { extractPureComponentChangeEntity } from './pureComponentChange';

const baseMessage = {
  mediaId: null,
  optimisticMedia: undefined,
  whisperToUsers: null,
  isAction: false,
};

const makeParsed = (text: string, entities: ParseResult['entities']): ParseResult => ({
  text,
  entities,
  isAction: false,
  isRoll: false,
  inGame: null,
  characterName: '',
  asTarget: null,
  modifiers: [],
  whisperToUsernames: null,
  broadcast: true,
});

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
  const parsed = makeParsed('.st hp-15', [{ type: 'ComponentReport', ...report }]);
  assert.deepEqual(extractPureComponentChangeEntity(parsed, baseMessage), {
    type: 'ComponentReport',
    ...report,
  });
});

test('ignores pure change detection when surrounding text, media, whisper, or action exist', () => {
  const report = changeEntity(3, 9);
  const withProse = makeParsed('hit .st hp-15', [
    { type: 'Text', start: 0, len: 4 },
    { type: 'ComponentReport', ...report },
  ]);
  assert.equal(extractPureComponentChangeEntity(withProse, baseMessage), null);

  const pureParsed = makeParsed('.st hp-15', [{ type: 'ComponentReport', ...changeEntity(0, 9) }]);
  assert.equal(
    extractPureComponentChangeEntity(pureParsed, { ...baseMessage, mediaId: 'img-1' }),
    null,
  );
  assert.equal(
    extractPureComponentChangeEntity(pureParsed, { ...baseMessage, whisperToUsers: ['u1'] }),
    null,
  );
  assert.equal(
    extractPureComponentChangeEntity(pureParsed, { ...baseMessage, isAction: true }),
    null,
  );
});
