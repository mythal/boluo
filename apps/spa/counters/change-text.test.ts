import assert from 'node:assert/strict';
import test from 'node:test';
import type { ComponentChangePreview } from '@boluo/api';
import { intl } from '../test-helpers/intl';
import { counterChangesText } from './change-text';

const change = (key: string, componentType: string, displayName = ''): ComponentChangePreview => {
  const payload = (value: number) =>
    ({ payloadType: 'JSON', schemaVersion: 1, data: { value } }) as const;
  return {
    component: { scopeId: 'scope', entryId: key, key, componentType },
    displayName,
    before: payload(12),
    after: payload(9),
  };
};

test('counter changes are listed by display name, or else by key', () => {
  const changes = [change('hp', 'core/counter', '生命值'), change('san', 'core/counter')];
  assert.equal(counterChangesText(intl, changes), '生命值 12 → 9, san 12 → 9');
});

test('there is no text without changes, or if some are not to counters', () => {
  assert.equal(counterChangesText(intl, []), null);
  const mixed = [change('hp', 'core/counter'), change('note', 'core/other')];
  assert.equal(counterChangesText(intl, mixed), null);
});
