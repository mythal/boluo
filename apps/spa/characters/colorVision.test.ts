import { assistColor, hexToOklab, palette, simulateVision, type Deficiency } from '@boluo/color';
import { getNameColorPresentation } from '@boluo/ui/chat/NameBox';
import assert from 'node:assert/strict';
import test from 'node:test';

const SRGB_8BIT_ROUNDING_TOLERANCE = 0.001;

function minimumDistance(theme: 'light' | 'dark', mode: Deficiency, strength: number) {
  const colors = Object.values(palette).map((entry) => {
    const assisted = assistColor(entry[theme], { mode, strength });
    const { color } = getNameColorPresentation(assisted, theme, { type: 'name-box', inGame: true });
    return hexToOklab(simulateVision(color!, mode))!;
  });
  return Math.min(
    ...colors.flatMap((a, i) =>
      colors.slice(i + 1).map((b) => Math.hypot(a.l - b.l, a.a - b.a, a.b - b.b)),
    ),
  );
}

for (const theme of ['light', 'dark'] as const) {
  for (const mode of ['protan', 'deutan', 'tritan'] as const) {
    test(`${mode} improves minimum simulated name separation after ${theme} theme contrast adjustment`, () => {
      const baseline = minimumDistance(theme, mode, 0);
      assert.ok(minimumDistance(theme, mode, 1) > baseline);
      for (let percent = 1; percent < 100; percent++) {
        const distance = minimumDistance(theme, mode, percent / 100);
        assert.ok(
          distance >= baseline - SRGB_8BIT_ROUNDING_TOLERANCE,
          `${percent}% reduced separation from ${baseline} to ${distance}`,
        );
      }
    });
  }
}
