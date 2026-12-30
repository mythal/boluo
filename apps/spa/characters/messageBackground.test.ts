import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getInGameColors } from '@boluo/ui/chat/NameBox';

const themeCss = readFileSync(
  new URL('../../../packages/tailwind-config/theme.tailwind.css', import.meta.url),
  'utf8',
);

const inGameBackgroundInCss = (theme: string): string | undefined => {
  const start = themeCss.indexOf(`[data-theme='${theme}']`);
  assert.notEqual(start, -1, theme);
  return /--color-message-in-game-bg: (#\w+);/.exec(themeCss.slice(start))?.[1];
};

for (const theme of ['light', 'dusha'] as const) {
  test(`name colors are adjusted to the in-game background of the ${theme} theme`, () => {
    assert.equal(getInGameColors(theme).message.toLowerCase(), inGameBackgroundInCss(theme));
  });
}
