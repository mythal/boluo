import assert from 'node:assert/strict';
import test from 'node:test';
import type { EntryComponentMatch } from '@boluo/api';
import {
  applyEditorSessionUpdate,
  type EditorDraftState,
  evaluateSession,
  resolveEditorTarget,
} from './character-state-editor-session';

const makeEntry = (id: string, key: string, value: number, displayName = ''): EntryComponentMatch =>
  ({
    id,
    key,
    aliases: [],
    scopeId: 'scope-1',
    displayName,
    metadataVersion: 'm1',
    componentType: 'core/counter',
    component: {
      payloadType: 'JSON',
      schemaVersion: 1,
      version: 'c1',
      data: { value },
    },
  }) as unknown as EntryComponentMatch;

const hp = makeEntry('a', 'hp', 10, 'HP');
const mp = makeEntry('b', 'mp', 5, 'MP');

const setDisplayName =
  (displayName: string) =>
  (current: EditorDraftState): EditorDraftState => ({
    ...current,
    draft: { ...current.draft, displayName },
  });

const setAliasDraft =
  (aliasDraft: string) =>
  (current: EditorDraftState): EditorDraftState => ({ ...current, aliasDraft });

const editMp = (
  prev: EditorDraftState | null,
  updater: (current: EditorDraftState) => EditorDraftState,
) =>
  applyEditorSessionUpdate({
    prev,
    selectedEntry: mp,
    entries: [mp],
    sortedEntries: [mp],
    updater,
  });

test('falls back to the first remaining entry when the selected entry is deleted remotely', () => {
  const target = resolveEditorTarget({
    editSession: null,
    selection: { type: 'EXISTING', entryId: hp.id },
    entries: [mp],
    sortedEntries: [mp],
  });
  assert.equal(target.selectedEntry?.id, mp.id);
  assert.equal(target.isRemotelyDeleted, false);
  assert.deepEqual(target.effectiveSelection, { type: 'EXISTING', entryId: mp.id });
});

test('editing the fallback entry binds the session to it instead of the deleted selection', () => {
  const session = editMp(null, setDisplayName('Magic'));
  assert.equal(session?.entryId, mp.id);

  const target = resolveEditorTarget({
    editSession: session,
    selection: { type: 'EXISTING', entryId: hp.id },
    entries: [mp],
    sortedEntries: [mp],
  });
  assert.equal(target.selectedEntry?.id, mp.id);
  assert.equal(target.isRemotelyDeleted, false);
});

test('typing an alias opens a session and clearing it discards the session', () => {
  const session = editMp(null, setAliasDraft('mana'));
  assert.equal(session?.entryId, mp.id);
  assert.equal(session?.aliasDraft, 'mana');
  assert.equal(editMp(session, setAliasDraft('')), null);
});

test('keeps the only copy of a remotely deleted entry even after its edits are undone', () => {
  const session = editMp(null, setDisplayName('Magic'));
  const target = resolveEditorTarget({
    editSession: session,
    selection: { type: 'EXISTING', entryId: mp.id },
    entries: [hp],
    sortedEntries: [hp],
  });
  assert.equal(target.isRemotelyDeleted, true);
  assert.equal(target.selectedEntry, null);

  const undone = applyEditorSessionUpdate({
    prev: session,
    selectedEntry: target.selectedEntry,
    entries: [hp],
    sortedEntries: [hp],
    updater: setDisplayName('MP'),
  });
  assert.equal(undone?.entryId, mp.id);
  assert.equal(undone?.draft.displayName, 'MP');
});

test('clearing current value keeps the edit session open and marks it invalid until restored', () => {
  const entry = makeEntry('a', 'hp', 10, 'HP');

  const cleared = applyEditorSessionUpdate({
    prev: null,
    selectedEntry: entry,
    entries: [entry],
    sortedEntries: [entry],
    updater: (current) => ({ ...current, valueInput: '' }),
  });
  assert.notEqual(cleared, null);
  if (cleared == null) assert.fail('Expected edit session to remain open');
  assert.equal(cleared.valueInput, '');
  const clearedEval = evaluateSession(cleared);
  assert.equal(clearedEval.parsedValue, null);
  assert.equal(clearedEval.hasChanges, true);

  const updated = applyEditorSessionUpdate({
    prev: cleared,
    selectedEntry: entry,
    entries: [entry],
    sortedEntries: [entry],
    updater: (current) => ({ ...current, valueInput: '25' }),
  });
  assert.notEqual(updated, null);
  if (updated == null) assert.fail('Expected edit session to remain open');
  assert.equal(evaluateSession(updated).hasChanges, true);

  const restored = applyEditorSessionUpdate({
    prev: updated,
    selectedEntry: entry,
    entries: [entry],
    sortedEntries: [entry],
    updater: (current) => ({ ...current, valueInput: '10' }),
  });
  assert.equal(restored, null);
});
