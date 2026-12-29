import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { apiUrl } from './environment';
import { apiResult, registerPlayer } from './player';
import { compose, createSpace, type Room, roomUrl, sendDraft } from './room';

let player: APIRequestContext;
let room: Room;

test.beforeAll(async () => {
  player = await registerPlayer('Alice');
  room = await createSpace(player, { spaceName: 'Quick switch E2E', channelName: 'Session' });
  for (const [name, key] of [
    ['多鲁', 'dolu'],
    ['达拉', 'dara'],
  ]) {
    await apiResult(
      await player.post('/api/characters/create', {
        data: {
          spaceId: room.spaceId,
          name,
          key,
          color: '',
          accessPolicy: 'PUBLIC',
          accessChannelId: null,
        },
      }),
    );
  }
});

test.afterAll(() => player?.dispose());

const popover = (page: Page) => page.getByRole('group', { name: 'Quick switch', exact: true });

test.beforeEach(async ({ page, baseURL }) => {
  await page.context().addCookies((await player.storageState()).cookies);
  await page.addInitScript(
    (url) => localStorage.setItem('boluo-backend-config-v1', JSON.stringify(url)),
    apiUrl,
  );
  await page.goto(roomUrl(baseURL, room));
  await compose(page).click();
});

async function sendAndContinue(page: Page) {
  await sendDraft(page);
  await compose(page).click();
}

test('an abbreviation switches the character, for the messages that follow too', async ({
  page,
}) => {
  await page.keyboard.type('dl');
  await expect(popover(page).getByRole('button', { name: '多鲁' })).toBeVisible();
  await page.keyboard.type(';');
  await expect(compose(page)).toHaveValue('.as @dolu; ');
  await expect(popover(page)).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await expect(compose(page)).toHaveValue('dl;');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('x');
  await expect(popover(page)).toHaveCount(0);
  await page.keyboard.type(';');
  await expect(compose(page)).toHaveValue('dx;');

  await compose(page).fill('');
  await page.keyboard.type('dl');
  await expect(popover(page)).toBeVisible();
  await page.keyboard.type(';d');
  await expect(compose(page)).toHaveValue('.as @dolu; d');
  await page.waitForTimeout(600);
  await expect(popover(page)).toHaveCount(0);
  await page.keyboard.type('a;');
  await expect(compose(page)).toHaveValue('.as @dolu; da;');
  await sendAndContinue(page);
  await expect(compose(page)).toHaveValue('.as @dolu; ');
  await page.keyboard.type('da');
  await expect(popover(page)).toBeVisible();
  await page.keyboard.type(';');
  await expect(compose(page)).toHaveValue('.as @dara; ');
});

test('out of game, an abbreviation only switches once the popover is shown', async ({ page }) => {
  await page.keyboard.type('.out dl;');
  await expect(compose(page)).toHaveValue('.out dl;');
  await compose(page).fill('');
  await page.keyboard.type('.out dl');
  await expect(popover(page)).toBeVisible();
  await page.keyboard.type(';');
  await expect(compose(page)).toHaveValue('.as @dolu; ');
});

test('typing on right after a switch keeps the caret at the end', async ({ page }) => {
  await page.keyboard.type('dl');
  await expect(popover(page)).toBeVisible();
  for (const pause of [0, 1, 3, 8, 20]) {
    await compose(page).fill('');
    await page.keyboard.type('dl;hello there', { delay: pause });
    await expect(compose(page)).toHaveValue('.as @dolu; hello there');
    await page.waitForTimeout(50);
    expect(await compose(page).evaluate((node: HTMLTextAreaElement) => node.selectionStart)).toBe(
      '.as @dolu; hello there'.length,
    );
  }
  await compose(page).fill('');
  await page.keyboard.type('dl;h');
  await page.waitForTimeout(100);
  await page.keyboard.type('ello');
  await expect(compose(page)).toHaveValue('.as @dolu; hello');
});

test('semicolons go back to the characters used before', async ({ page }) => {
  for (const abbreviation of ['dolu', 'dara']) {
    await page.keyboard.type(`${abbreviation};`);
    await page.keyboard.type('hello');
    await sendAndContinue(page);
  }
  await expect(compose(page)).toHaveValue('.as @dara; ');
  await page.keyboard.type(';');
  await expect(popover(page).getByRole('button', { name: '多鲁' })).toBeVisible();
  await page.keyboard.type(' ');
  await expect(compose(page)).toHaveValue('.as @dolu; ');
  await page.reload();
  await compose(page).fill('');
  await page.keyboard.type(';; ');
  await expect(compose(page)).toHaveValue('.as @dolu; ');
});

test('the popover can be turned off, and on again in the name panel', async ({ page }) => {
  await page.keyboard.type('dl');
  await popover(page).getByRole('button', { name: 'Turn off quick switch' }).click();
  await page.keyboard.type(';');
  await expect(compose(page)).toHaveValue('dl;');
  const namePanelToggle = page.getByRole('button', { name: 'Quick switch', exact: true });
  await namePanelToggle.click();
  await expect(page.getByText('In Character', { exact: true })).toBeVisible();
  await compose(page).click();
  await compose(page).fill('');
  await page.keyboard.type('dl;');
  await expect(compose(page)).toHaveValue('.as @dolu; ');
});

test('an input method can confirm the switch', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can simulate an input method');
  await page.keyboard.type('dl');
  await expect(popover(page)).toBeVisible();
  await compose(page).fill('');
  const input = await page.context().newCDPSession(page);
  const composeText = (text: string) =>
    input.send('Input.imeSetComposition', {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
  await composeText('d');
  await composeText('d l');
  await expect(popover(page).getByRole('button', { name: '多鲁' })).toBeVisible();
  await input.send('Input.insertText', { text: 'dl' });
  await expect(compose(page)).toHaveValue('dl');
  await composeText('；');
  await input.send('Input.insertText', { text: '；' });
  await expect(compose(page)).toHaveValue('.as @dolu; ');
});
