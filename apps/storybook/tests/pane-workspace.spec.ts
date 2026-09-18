import { expect, test, type Locator, type Page } from '@playwright/test';

const openStory = async (page: Page, story = 'playground') => {
  await page.goto(`/iframe.html?id=panes-workspace--${story}&viewMode=story`);
  await expect(page.getByRole('button', { name: 'Reset', exact: true })).toBeVisible();
};
const bounds = async (locator: Locator) => {
  const rect = await locator.boundingBox();
  expect(rect).not.toBeNull();
  return rect!;
};
const pane = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const move = async (page: Page, source: string, target: string, below: boolean) => {
  const from = await bounds(page.getByRole('button', { name: `Move pane: ${source}` }));
  const to = await bounds(pane(page, target));
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height * (below ? 0.8 : 0.2), { steps: 12 });
  await page.mouse.up();
};
const resize = async (page: Page, separator: Locator, dx: number, dy: number, cancel = false) => {
  const rect = await bounds(separator);
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2 + dx, rect.y + rect.height / 2 + dy, { steps: 10 });
  if (cancel) await page.keyboard.press('Escape');
  await page.mouse.up();
};
const height = async (page: Page, name: string) => (await bounds(pane(page, name))).height;
const width = async (page: Page, name: string) => (await bounds(pane(page, name))).width;

// These checks exercise the production renderer; model tests cannot detect remounts.
test('moving panes across columns preserves content, input selection and focus', async ({
  page,
}) => {
  await openStory(page);
  await page.getByRole('button', { name: 'Increase count' }).click();
  const input = page.getByLabel('Clues text');
  await input.fill('An unsaved clue');
  await input.evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(2, 7));
  const originalInput = await input.elementHandle();
  await move(page, 'Clues', 'Campaign notes', true);
  await expect(input).toHaveValue('An unsaved clue');
  expect(await originalInput?.evaluate((node) => node.isConnected)).toBe(true);
  await expect(input).toBeFocused();
  expect(
    await input.evaluate((node: HTMLTextAreaElement) => [node.selectionStart, node.selectionEnd]),
  ).toEqual([2, 7]);
  // Moving the last pane also removes its source column.
  await move(page, 'Session clock', 'Campaign notes', false);
  await expect(page.getByLabel('Count', { exact: true })).toHaveText('1');
  await expect(input).toHaveValue('An unsaved clue');
  await expect(page.getByRole('separator', { name: 'Resize columns 1 and 2' })).toHaveCount(0);
});

test('row resizing preserves other rows, supports cancellation, and enforces minimum size', async ({
  page,
}) => {
  await openStory(page, 'three-rows');
  const divider = page.getByRole('separator', { name: 'Resize panes 1 and 2 in column 1' });
  const first = await height(page, 'Campaign notes');
  const second = await height(page, 'Session clock');
  const last = await height(page, 'Clues');
  await resize(page, divider, 0, 40);
  await expect
    .poll(async () => Math.abs((await height(page, 'Campaign notes')) - first - 40))
    .toBeLessThan(2);
  expect(Math.abs((await height(page, 'Session clock')) - second + 40)).toBeLessThan(2);
  expect(Math.abs((await height(page, 'Clues')) - last)).toBeLessThan(2);
  const committed = await height(page, 'Campaign notes');
  await resize(page, divider, 0, -20, true);
  expect(Math.abs((await height(page, 'Campaign notes')) - committed)).toBeLessThan(2);
  await divider.focus();
  await page.keyboard.press('ArrowUp');
  await expect
    .poll(async () => Math.abs((await height(page, 'Campaign notes')) - committed + 16))
    .toBeLessThan(2);
  await resize(page, divider, 0, -800);
  await expect.poll(() => height(page, 'Campaign notes')).toBe(160);
});

test('column resizing persists its preview without moving pane content', async ({ page }) => {
  await openStory(page);
  await page.getByLabel('Campaign notes text').fill('Keep this note');
  const divider = page.getByRole('separator', { name: 'Resize columns 1 and 2' });
  const first = await width(page, 'Campaign notes');
  const second = await width(page, 'Session clock');
  await resize(page, divider, 80, 0);
  await expect
    .poll(async () => Math.abs((await width(page, 'Campaign notes')) - first - 80))
    .toBeLessThan(2);
  expect(Math.abs((await width(page, 'Session clock')) - second + 80)).toBeLessThan(2);
  await resize(page, divider, -30, 0, true);
  expect(Math.abs((await width(page, 'Campaign notes')) - first - 80)).toBeLessThan(2);
  await expect(page.getByLabel('Campaign notes text')).toHaveValue('Keep this note');
});

test('a narrow, short workspace scrolls instead of crushing its panes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await openStory(page, 'three-rows');
  for (const name of ['Campaign notes', 'Session clock', 'Clues'])
    expect(await height(page, name)).toBeGreaterThanOrEqual(160);
  await page.getByLabel('Clues text').fill('Still editable');
  await expect(page.getByLabel('Clues text')).toBeInViewport();
  expect(await width(page, 'Clues')).toBeLessThanOrEqual(390);
});
