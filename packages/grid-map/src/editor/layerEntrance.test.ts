import assert from 'node:assert/strict';
import test from 'node:test';
import { type CellChange, applyChanges } from '../command';
import { createGridMap } from '../model';
import { layerFalls, layersWithVisibleCells } from './layerEntrance';

const viewport = { width: 1300, height: 850 };
const normal = { kind: 'normal' } as const;
const mask = { kind: 'mask' } as const;

test('the lowest layer and the masks stay in place', () => {
  const falls = layerFalls([mask, normal, normal, mask, normal], viewport);
  assert.deepEqual(
    falls.map(({ heightPx }) => heightPx === 0),
    [true, true, false, true, false],
  );
});

test('higher layers fall from higher up and land later', () => {
  const [, low, middle, high] = layerFalls([normal, normal, normal, normal], viewport);
  assert.ok(low!.heightPx < middle!.heightPx && middle!.heightPx < high!.heightPx);
  assert.ok(low!.delayMs < middle!.delayMs && middle!.delayMs < high!.delayMs);
});

test('more layers neither rise higher nor take longer', () => {
  const highestOf = (count: number) =>
    layerFalls(
      Array.from({ length: count }, () => normal),
      viewport,
    ).at(-1);
  assert.deepEqual(highestOf(12), highestOf(3));
});

test('empty layers and layers all under a mask do not count, unless the GM sees them', () => {
  const created = createGridMap(4, 4, 'square');
  const [covered, cover] = created.layers;
  const map = {
    ...created,
    layers: created.layers.map((layer) =>
      layer === cover ? { ...layer, kind: 'mask' as const } : layer,
    ),
  };
  const put = (layer: string): CellChange => ({
    layer,
    x: 1,
    y: 1,
    before: null,
    after: { bg: '#123456', fg: null, badge: '', text: '' },
  });
  const { layers } = applyChanges(map, [put(covered!.id), put(cover!.id)]);
  const idsFor = (gmMode: boolean) => layersWithVisibleCells(layers, gmMode).map(({ id }) => id);
  assert.deepEqual(idsFor(false), [cover!.id]);
  assert.deepEqual(idsFor(true), [covered!.id, cover!.id]);
});
