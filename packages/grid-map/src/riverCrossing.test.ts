import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeGridMap, encodeGridMap } from './codec';
import { createEditorState, visibleLayers } from './editor/state';
import { findLayer, getCell } from './model';
import { collectMapNotes } from './notes';
import { riverCrossing } from './riverCrossing';

const map = riverCrossing({ formatMessage: ({ defaultMessage }) => defaultMessage });

test('the crossing fills the board and survives export', () => {
  assert.equal(Object.keys(findLayer(map, 'terrain')!.cells).length, map.width * map.height);
  assert.deepEqual(decodeGridMap(encodeGridMap(map)), map);
  assert.equal(getCell(map, 'creature', 11, 7)?.text, 'Thug');
  assert.equal(createEditorState(map, 'creature').layer, 'creature');
  assert.equal(createEditorState(map, 'secrets').layer, 'terrain');
});

test('only GM mode reveals the guard and the ambush', () => {
  const notes = (gmMode: boolean) =>
    collectMapNotes(visibleLayers(map, new Set(), gmMode), gmMode)
      .map((note) => note.text.detail)
      .join(' ');
  assert.match(notes(false), /Three knocks/);
  assert.doesNotMatch(notes(false), /missing guard|lookout/);
  assert.match(notes(true), /missing guard/);
  assert.match(notes(true), /lookout/);
});
