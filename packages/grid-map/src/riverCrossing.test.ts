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
  assert.equal(getCell(map, 'creature', 11, 7)?.text, 'Thug [←]');
  assert.equal(createEditorState(map, 'creature').layer, 'creature');
  assert.equal(createEditorState(map, 'secrets').layer, 'creature');
});

test('only GM mode reveals the tollkeeper and the ambush', () => {
  const notes = (gmMode: boolean) =>
    collectMapNotes(visibleLayers(map, new Set(), gmMode), gmMode, map.grid)
      .map((note) => note.text.detail)
      .join(' ');
  assert.match(notes(false), /unlicensed tolls/);
  assert.doesNotMatch(notes(false), /real tollkeeper|mushroom/);
  assert.match(notes(true), /real tollkeeper/);
  assert.match(notes(true), /mushroom/);
});
