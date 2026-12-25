import assert from 'node:assert/strict';
import test from 'node:test';
import type { EntryComponent } from '@boluo/api';
import { buildRemoveOperations } from './batch';

const component = (version: string, schemaVersion = 1): EntryComponent => ({
  version,
  modified: '',
  payloadType: 'JSON',
  schemaVersion,
  data: { broken: true },
});

test('removes only the given components, whatever they contain', () => {
  const entries = [
    { id: 'hp', components: { 'core/counter': component('c1', 99) } },
    { id: 'both', components: { 'core/counter': component('c2'), 'core/roll': component('r2') } },
  ];
  const remove = (entryId: string, expectedVersion: string) => ({
    type: 'Update',
    entryId,
    onEmpty: 'Delete',
    changes: [{ action: 'REMOVE', componentType: 'core/counter', expectedVersion }],
  });
  assert.deepEqual(buildRemoveOperations(entries, ['core/counter']), [
    remove('hp', 'c1'),
    remove('both', 'c2'),
  ]);
  assert.deepEqual(
    buildRemoveOperations(entries.slice(1), ['core/counter', 'core/roll']).map(
      (operation) => operation.type === 'Update' && operation.changes.length,
    ),
    [2],
  );
});
