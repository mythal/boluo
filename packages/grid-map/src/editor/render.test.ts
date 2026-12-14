import assert from 'node:assert/strict';
import test from 'node:test';
import { createGridMap, getVisibleCellParts } from '../model';
import { ChangeSet, applyCommand } from '../command';
import { PICK_POP_DURATION_MS, layerAppearances, pickPopPose } from './render';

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

test('pickPopPose pops in above the cell, then arcs leftward while fading out', () => {
  assert.equal(pickPopPose(-1), null);
  assert.equal(pickPopPose(PICK_POP_DURATION_MS), null);

  const start = pickPopPose(0);
  const popped = pickPopPose(PICK_POP_DURATION_MS * 0.25);
  const apex = pickPopPose(PICK_POP_DURATION_MS * 0.5);
  const lateArc = pickPopPose(PICK_POP_DURATION_MS * 0.9);
  assert.ok(start && popped && apex && lateArc);

  assert.ok(start.scale < 1);
  assert.ok(start.offsetY > 0);
  assert.equal(start.offsetX, 0);
  assert.equal(start.rotation, 0);
  assert.equal(start.ringOpacity, 1);

  assert.equal(popped.opacity, 1);
  assert.ok(popped.scale >= 0.99);
  assert.ok(popped.offsetY > start.offsetY);

  assert.ok(apex.offsetX < popped.offsetX);
  assert.ok(apex.offsetY > popped.offsetY);
  assert.ok(apex.rotation < 0);
  assert.equal(apex.ringOpacity, 0);

  assert.ok(lateArc.offsetX < apex.offsetX);
  assert.ok(lateArc.offsetY < apex.offsetY);
  assert.ok(lateArc.rotation < apex.rotation);
  assert.ok(lateArc.scale < apex.scale);
  assert.ok(lateArc.opacity > 0 && lateArc.opacity < apex.opacity);
});

test('pickPopPose keeps the cell stationary when reduced motion is preferred', () => {
  const hold = pickPopPose(PICK_POP_DURATION_MS * 0.3, true);
  const fading = pickPopPose(PICK_POP_DURATION_MS * 0.8, true);
  assert.ok(hold && fading);

  assert.equal(hold.scale, 1);
  assert.equal(hold.offsetX, 0);
  assert.equal(hold.offsetY, 0);
  assert.equal(hold.rotation, 0);
  assert.equal(hold.opacity, 1);

  assert.equal(fading.scale, 1);
  assert.equal(fading.offsetX, 0);
  assert.equal(fading.offsetY, 0);
  assert.equal(fading.rotation, 0);
  assert.ok(fading.opacity > 0 && fading.opacity < 1);
});
