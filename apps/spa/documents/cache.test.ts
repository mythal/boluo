import assert from 'node:assert/strict';
import test from 'node:test';
import { documentsKey } from '@boluo/hooks/useQueryDocuments';
import { documentVersionsKey } from './useDocumentVersions';

test('document queries wait for identity and isolate users in the same space', () => {
  const ref = { spaceId: 'space', documentId: 'note' };
  assert.equal(documentsKey(ref.spaceId, undefined), null);
  assert.notEqual(documentsKey(ref.spaceId, null), null);
  assert.notDeepEqual(documentsKey(ref.spaceId, null), documentsKey(ref.spaceId, 'alice'));
  assert.notDeepEqual(documentsKey(ref.spaceId, 'bob'), documentsKey(ref.spaceId, 'alice'));
  assert.equal(documentVersionsKey(ref, undefined), null);
  assert.equal(documentVersionsKey(ref, null), null);
  assert.notDeepEqual(documentVersionsKey(ref, 'bob'), documentVersionsKey(ref, 'alice'));
});
