import assert from 'node:assert/strict';
import test from 'node:test';
import { hexToOklab, simulateVision } from '@boluo/color';
import { createGridMap } from './model';
import { PALETTE } from './presets';
import { createMapDisplay, mapDisplayColor } from './vision';

function closestPair(colors: string[]) {
  const lab = colors.map((color) => hexToOklab(color)!);
  return Math.min(
    ...lab.flatMap((a, i) =>
      lab.slice(i + 1).map((b) => Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b)),
    ),
  );
}

for (const mode of ['protan', 'deutan', 'tritan'] as const) {
  test(mode + ' mapping is continuous next to each preset', () => {
    for (const { color } of PALETTE) {
      for (const strength of [0.5, 1]) {
        const vision = { mode, strength };
        const preset = mapDisplayColor(color, vision);
        for (const channel of [1, 256, 65536]) {
          const adjacent =
            '#' + (Number.parseInt(color.slice(1), 16) ^ channel).toString(16).padStart(6, '0');
          const distance = closestPair([preset, mapDisplayColor(adjacent, vision)]);
          assert.ok(distance < 0.01, color + ' and ' + adjacent + ' separated by ' + distance);
        }
      }
    }
  });
  test(mode + ' palette separates the nearest simulated pair', () => {
    const before = PALETTE.map((p) => simulateVision(p.color, mode));
    const after = PALETTE.map((p) =>
      simulateVision(mapDisplayColor(p.color, { mode, strength: 1 }), mode),
    );
    assert.ok(closestPair(after) > closestPair(before));
  });
}
test('display layers preserve source colors, share unchanged layers and handle custom colors', () => {
  const vision = { mode: 'protan', strength: 1 } as const;
  const display = createMapDisplay(vision);
  const source = { text: 'X', badge: '', fg: '#ad3289', bg: '#3B5DC9' };
  const layers = [{ ...createGridMap(3, 3).layers[0]!, cells: { '0,0': source } }];
  const shown = display.layers(layers);
  assert.equal(display.layers(layers)[0], shown[0]);
  assert.equal(createMapDisplay().layers(layers), layers);
  assert.equal(createMapDisplay({ ...vision, strength: 0 }).layers(layers), layers);
  assert.deepEqual(shown[0]!.cells['0,0'], {
    ...source,
    fg: mapDisplayColor('#ad3289', vision),
    bg: mapDisplayColor('#3b5dc9', vision),
  });
  assert.equal(source.bg, '#3B5DC9');
  assert.equal(source.fg, '#ad3289');
});
