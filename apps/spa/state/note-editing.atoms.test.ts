import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStore } from 'jotai';
import { isNoteEditingAtomFamily } from './note-editing.atoms';
import type { NotePane } from './pane-specs';
import { collectReachableWorkspaceNodes } from './panes';
import { editOpenNoteAtom, paneWorkspaceAtom, routeAtom } from './view.atoms';
import type { WorkspaceCanvas } from './view.types';

const SPACE = '11111111-1111-4111-8111-111111111111';
const canvas: WorkspaceCanvas = { isMobile: false, width: 1024, height: 760 };
const note = (documentId: string): NotePane => ({ type: 'NOTE', spaceId: SPACE, documentId });

const openNote = (documentId: string) => {
  const store = createStore();
  store.set(routeAtom, { type: 'SPACE', spaceId: SPACE });
  store.set(paneWorkspaceAtom, { type: 'OPEN_PANE', pane: note(documentId), canvas });
  const [node] = collectReachableWorkspaceNodes(store.get(paneWorkspaceAtom));
  const isEditing = () => store.get(isNoteEditingAtomFamily(node!.instanceId));
  return { store, isEditing };
};

test('only the panes of the given note start editing', () => {
  const { store, isEditing } = openNote('note-1');
  store.set(editOpenNoteAtom, 'note-2');
  assert.equal(isEditing(), false);
  store.set(editOpenNoteAtom, 'note-1');
  assert.equal(isEditing(), true);
});

test('a note is still edited after its pane is floated, until that is closed', () => {
  const { store, isEditing } = openNote('note-1');
  store.set(editOpenNoteAtom, 'note-1');

  store.set(paneWorkspaceAtom, {
    type: 'FLOAT_FROM_SLOT',
    slot: { kind: 'sub' },
    canvasSize: canvas,
  });
  const [float] = store.get(paneWorkspaceAtom).floats;
  assert.ok(float);
  assert.equal(isEditing(), true);

  store.set(paneWorkspaceAtom, {
    type: 'CLOSE_SLOT',
    slot: { kind: 'floating', floatId: float.id },
  });
  assert.equal(isEditing(), false);
});

test('leaving the space ends editing', () => {
  const { store, isEditing } = openNote('note-1');
  store.set(editOpenNoteAtom, 'note-1');
  store.set(routeAtom, { type: 'ROOT' });
  assert.equal(isEditing(), false);
});
