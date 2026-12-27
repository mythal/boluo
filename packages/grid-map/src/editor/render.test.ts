import assert from 'node:assert/strict';
import test from 'node:test';
import { boxGlyph } from '../boxDrawing';
import { createGridMap, getVisibleCellParts } from '../model';
import { ChangeSet, applyCommand } from '../command';
import { createLayerCommand } from '../operations';
import {
  PICK_POP_DURATION_MS,
  offsetToLowestLayer,
  layerAppearances,
  pickPopPose,
  singleLineJoins,
} from './render';

test('a covered badge stays hidden while visible text and background shift independently', () => {
  const base = createGridMap(3, 3);
  const map = {
    ...base,
    layers: [
      ...base.layers,
      {
        id: 'overlay',
        name: { kind: 'preset', preset: 'overlay' } as const,
        kind: 'normal' as const,
        icon: null,
        description: '',
        cells: {},
      },
    ],
  };
  const changes = new ChangeSet(map);
  changes.set('terrain', 1, 1, { text: 'A', badge: '1', fg: null, bg: null });
  changes.set('object', 1, 1, { text: 'B', badge: '', fg: null, bg: null });
  changes.set('overlay', 1, 1, { text: '', badge: '', fg: null, bg: '#123456' });
  const { layers } = applyCommand(map, changes.toCommand('paint')!);
  const parts = getVisibleCellParts(layers, 1, 1, { grid: 'square' });
  assert.ok(parts?.text && parts.bg);
  assert.equal(parts.badge, null);
  assert.equal(parts.text.value.text, 'B');
  const appearances = layerAppearances(layers, 40, {
    kind: 'shift',
    focus: 'creature',
    raised: Infinity,
  });
  assert.ok(appearances.get(parts.text.layer)!.offset < 0);
  assert.ok(appearances.get(parts.bg.layer)!.offset > 0);
  assert.equal(appearances.has('creature'), false);
});

test('upper layers rise level by level, and lower layers sink likewise', () => {
  const { layers } = createGridMap(3, 3);
  const at = (raised: number) => {
    const appearances = layerAppearances(layers, 40, { kind: 'shift', focus: 'terrain', raised });
    return [appearances.get('object')!, appearances.get('creature')!] as const;
  };
  assert.equal(
    layerAppearances(layers, 40, { kind: 'shift', focus: 'terrain', raised: 0 }).size,
    0,
  );
  const [firstObject, firstCreature] = at(1);
  assert.ok(firstObject.offset > 0);
  assert.equal(firstCreature.offset, firstObject.offset);
  const [object, creature] = at(Infinity);
  assert.equal(object.offset, firstObject.offset);
  assert.equal(creature.offset, 2 * object.offset);

  const sunk = (raised: number) =>
    layerAppearances(layers, 40, { kind: 'shift', focus: 'creature', raised }).get('terrain')!
      .offset;
  assert.ok(sunk(1) < 0);
  assert.equal(sunk(2), 2 * sunk(1));
  assert.equal(sunk(Infinity), sunk(2));
});

test('a missing focus leaves every visible layer unchanged', () => {
  const { layers } = createGridMap(3, 3);
  assert.equal(
    layerAppearances(layers, 40, { kind: 'shift', focus: 'hidden', raised: Infinity }).size,
    0,
  );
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

test('singleLineJoins stops at fog in player view so hidden walls do not leak', () => {
  let map = createGridMap(3, 1);
  const mask = createLayerCommand(map, {
    kind: 'mask',
    name: { kind: 'custom', text: 'Fog' },
    fillMask: false,
  })!;
  map = applyCommand(map, mask.command);

  const changes = new ChangeSet(map);
  changes.set('terrain', 0, 0, { text: '═', badge: '', fg: null, bg: null });
  changes.set('terrain', 1, 0, { text: '─', badge: '', fg: null, bg: null });
  changes.set(mask.layerId, 1, 0, { text: '', badge: '', fg: null, bg: '#334155' });
  map = applyCommand(map, changes.toCommand('paint')!);

  const doubleHorizontal = boxGlyph('═')!;
  assert.deepEqual(
    singleLineJoins(doubleHorizontal, map.layers, 'terrain', { x: 0, y: 0 }, true),
    [],
  );
  assert.deepEqual(
    singleLineJoins(doubleHorizontal, map.layers, 'terrain', { x: 0, y: 0 }, false),
    ['right'],
  );
});

test('the ground is off the cells only while layers have sunk below the focused one', () => {
  const { layers } = createGridMap(3, 3);
  const at = (focus: string, raised: number) =>
    offsetToLowestLayer(layers, 40, { kind: 'shift', focus, raised });
  assert.equal(offsetToLowestLayer(layers, 40, { kind: 'normal' }), null);
  assert.equal(at('creature', 0), null);
  assert.equal(at('terrain', 2), null);
  const first = at('creature', 1)!;
  const settled = at('creature', Infinity)!;
  assert.ok(first.y > 0 && settled.y > first.y);
});
