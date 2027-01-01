import assert from 'node:assert/strict';
import test from 'node:test';
import type { EntityOf } from '@boluo/api';
import type { MessageItem } from '../../state/channel.types';
import { isContinuousMessage } from './isContinuousMessage';

const message = (overrides: Partial<MessageItem> = {}): MessageItem =>
  ({
    type: 'MESSAGE',
    senderId: 'user-a',
    name: 'Character A',
    characterId: 'character-a',
    portraitId: 'portrait-a',
    text: 'Hello',
    entities: [{ type: 'Text', start: 0, len: 5 }],
    ...overrides,
  }) as MessageItem;

test('messages with the same character and portrait are continuous', () => {
  assert.equal(isContinuousMessage(message(), message()), true);
});

test('a character change breaks message continuity', () => {
  assert.equal(isContinuousMessage(message(), message({ characterId: 'character-b' })), false);
});

test('a portrait change breaks message continuity', () => {
  assert.equal(isContinuousMessage(message(), message({ portraitId: 'portrait-b' })), false);
});

test('an in-game mode change breaks message continuity', () => {
  assert.equal(isContinuousMessage(message({ inGame: true }), message({ inGame: false })), false);
  assert.equal(
    isContinuousMessage(message({ inGame: false }), message({ inGame: undefined })),
    true,
  );
});

test('null and omitted character attribution are treated equally', () => {
  assert.equal(
    isContinuousMessage(
      message({ characterId: null, portraitId: null }),
      message({ characterId: undefined, portraitId: undefined }),
    ),
    true,
  );
});

const report: EntityOf<'ComponentReport'> = {
  type: 'ComponentReport',
  start: 0,
  len: 8,
  report: { type: 'Change', items: [] },
};
const stateChange = message({ text: '.st hp-1', entities: [report] });

test('a message after a state change row shows its name again', () => {
  assert.equal(isContinuousMessage(stateChange, message()), false);
});

test('a state change with other text is a regular message and keeps continuity', () => {
  const withText = message({
    text: '.st hp-1 Ouch',
    entities: [report, { type: 'Text', start: 8, len: 5 }],
  });
  assert.equal(isContinuousMessage(withText, message()), true);
});

test('a state change that failed to send is a regular message and keeps continuity', () => {
  const unsent = message({ ...stateChange, failTo: { type: 'SEND' } as MessageItem['failTo'] });
  assert.equal(isContinuousMessage(unsent, message()), true);
});

test('an indent change breaks message continuity while equal indents stay continuous', () => {
  assert.equal(isContinuousMessage(message({ indent: 0 }), message({ indent: undefined })), true);
  assert.equal(isContinuousMessage(message({ indent: 2 }), message({ indent: 2 })), true);
  assert.equal(isContinuousMessage(message({ indent: 1 }), message({ indent: 2 })), false);
  assert.equal(isContinuousMessage(message({ indent: 1 }), message({ indent: 0 })), false);
});

test('a master status change breaks message continuity', () => {
  assert.equal(
    isContinuousMessage(message({ isMaster: true }), message({ isMaster: false })),
    false,
  );
  assert.equal(isContinuousMessage(message({ isMaster: true }), message({ isMaster: true })), true);
});
