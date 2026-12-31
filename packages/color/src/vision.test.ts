import assert from 'node:assert/strict';
import test from 'node:test';
import { assistColor, daltonize, simulateVision } from './vision';

test('simulation uses linear sRGB and both tritan projection planes', () => {
  assert.equal(simulateVision('#3b5dc9', 'protan'), '#076CCD');
  assert.equal(simulateVision('#b91c1c', 'deutan'), '#776A12');
  assert.equal(simulateVision('#ff0000', 'tritan'), '#FF004E');
  assert.equal(simulateVision('#0000ff', 'tritan'), '#006288');
});

for (const mode of ['protan', 'deutan', 'tritan'] as const) {
  test(mode + ' adjustments preserve neutrals, invalid inputs and disabled colors', () => {
    for (const adjust of [assistColor, daltonize]) {
      for (const color of ['#000000', '#888888', '#FFFFFF', 'invalid']) {
        assert.equal(adjust(color, { mode, strength: 1 }), color);
      }
      const color = '#cf135a';
      assert.equal(adjust(color, { mode: 'none', strength: 1 }), color);
      assert.equal(adjust(color, { mode, strength: 0 }), color);
      assert.notEqual(adjust(color, { mode, strength: 0.5 }), adjust(color, { mode, strength: 1 }));
    }
  });
}

test('full protan assistance keeps pale cyan shades distinct from each other and white', () => {
  const colors = ['#AAFFFF', '#CCFFFF', '#FFFFFF'];
  const adjusted = colors.map((color) => assistColor(color, { mode: 'protan', strength: 1 }));
  assert.equal(new Set(adjusted).size, colors.length);
});
