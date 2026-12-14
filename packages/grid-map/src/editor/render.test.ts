import assert from 'node:assert/strict';
import test from 'node:test';
import { createGridMap, getVisibleCellParts } from '../model';
import { ChangeSet, applyCommand } from '../command';
import { layerAppearances } from './render';

test('a covered badge stays hidden while visible text and background shift independently', () => {
  const map = createGridMap(3, 3);
  const changes = new ChangeSet(map);
  changes.set('terrain', 1, 1, { text: 'A', badge: '1', fg: null, bg: null });
  changes.set('object', 1, 1, { text: 'B', badge: '', fg: null, bg: null });
  changes.set('overlay', 1, 1, { text: '', badge: '', fg: null, bg: '#123456' });
  const { layers } = applyCommand(map, changes.toCommand('paint')!);
  const parts = getVisibleCellParts(layers, 1, 1);
  assert.ok(parts?.text && parts.bg);
  assert.equal(parts.badge, null);
  assert.equal(parts.text.value.text, 'B');
  const { appearances } = layerAppearances(layers, 40, {
    kind: 'shift',
    focus: 'creature',
    progress: 1,
  });
  assert.ok(appearances.get(parts.text.layer)!.offset < 0);
  assert.ok(appearances.get(parts.bg.layer)!.offset > 0);
  assert.equal(appearances.has('creature'), false);
});

test('a missing focus or a settled shift leaves every visible layer unchanged', () => {
  const { layers } = createGridMap(3, 3);
  const normal = layerAppearances(layers, 40, { kind: 'normal' });
  for (const [focus, progress] of [
    ['terrain', 0],
    ['hidden', 1],
  ] as const) {
    assert.deepEqual(layerAppearances(layers, 40, { kind: 'shift', focus, progress }), normal);
  }
});
