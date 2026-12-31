import assert from 'node:assert/strict';
import test from 'node:test';
import type { EntryComponent, EntryComponentMatch, EntryMetadata } from '@boluo/api';
import { entriesFromMatches, joinEntryComponents } from './scope-entries';

const metadata = (id: string): EntryMetadata => ({
  id,
  scopeId: 'scope',
  key: id,
  aliases: [],
  displayName: '',
  referenceDocumentId: null,
  tags: [],
  posP: 1,
  posQ: 1,
  pos: 1,
  metadataVersion: 'm1',
  created: '',
  modified: '',
});
const component = (version: string): EntryComponent => ({
  version,
  modified: '',
  payloadType: 'JSON',
  schemaVersion: 1,
  data: {},
});
const match = (id: string, componentType: string): EntryComponentMatch => ({
  ...metadata(id),
  componentType,
  component: component(`${id} ${componentType}`),
});
const versions = (entries: ReturnType<typeof entriesFromMatches>) =>
  entries.map(({ id, components }) => [
    id,
    ...Object.values(components).map((component) => component.version),
  ]);

test('an entry gets all of its components, and entries without any stay', () => {
  const matches = [match('a', 'core/counter'), match('gone', 'core/roll'), match('a', 'core/roll')];
  assert.deepEqual(versions(joinEntryComponents([metadata('a'), metadata('b')], matches)), [
    ['a', 'a core/counter', 'a core/roll'],
    ['b'],
  ]);
  assert.deepEqual(versions(entriesFromMatches(matches)), [
    ['a', 'a core/counter', 'a core/roll'],
    ['gone', 'gone core/roll'],
  ]);
});
