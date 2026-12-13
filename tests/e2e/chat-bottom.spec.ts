import { randomUUID } from 'node:crypto';
import {
  expect,
  request,
  test,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type WebSocket,
} from '@playwright/test';
import type {
  ChannelWithMaybeMember,
  Message,
  SpaceWithMember,
} from '../../packages/types/bindings';
import { apiUrl } from './environment';

const channelName = 'Session notes';
let reader: APIRequestContext;
let writer: APIRequestContext;
const contexts: BrowserContext[] = [];

async function apiResult<T>(
  response: Pick<APIResponse, 'url' | 'status' | 'ok' | 'json'>,
): Promise<T> {
  const endpoint = new URL(response.url()).pathname;
  const result = (await response.json()) as { isOk: boolean; ok: T; err?: { code: string } };
  expect(
    response.ok() && result.isOk,
    `${endpoint} returned ${response.status()} ${result.err?.code ?? ''}`,
  ).toBe(true);
  return result.ok;
}

async function registerPlayer(nickname: string) {
  const session = await request.newContext({ baseURL: apiUrl });
  const username = `e2e_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
  const password = randomUUID();
  try {
    await apiResult(
      await session.post('/api/users/register', {
        data: { email: `${username}@example.test`, username, nickname, password },
      }),
    );
    await apiResult(await session.post('/api/users/login', { data: { username, password } }));
    return session;
  } catch (error) {
    await session.dispose();
    throw error;
  }
}

test.beforeAll(async () => {
  reader = await registerPlayer('Alice');
  writer = await registerPlayer('Bob');
});

test.afterAll(async () => {
  await Promise.all([reader?.dispose(), writer?.dispose()]);
});

test.afterEach(async () => {
  await Promise.all(contexts.splice(0).map((context) => context.close()));
});

async function createRoom(historyCount = 21) {
  // A fresh host per room keeps each account under the server's hourly space creation limit.
  const host = await registerPlayer('Host');
  try {
    const { space } = await apiResult<SpaceWithMember>(
      await host.post('/api/spaces/create', {
        data: {
          name: 'Chat scrolling E2E',
          description: '',
          password: null,
          defaultDiceType: 'd20',
          firstChannelName: channelName,
          firstChannelType: 'IN_GAME',
        },
      }),
    );
    const channels = await apiResult<ChannelWithMaybeMember[]>(
      await host.get('/api/channels/by_space', { params: { id: space.id } }),
    );
    const channel = channels.find(({ channel }) => channel.name === channelName)?.channel;
    if (!channel) throw new Error('The new space has no chat channel');
    const invitation = await apiResult<string>(
      await host.get('/api/spaces/token', { params: { id: space.id } }),
    );
    for (const [player, characterName] of [
      [reader, 'Alice'],
      [writer, 'Bob'],
    ] as const) {
      await apiResult(
        await player.post('/api/spaces/join', {
          params: { spaceId: space.id, token: invitation },
          data: {},
        }),
      );
      await apiResult(
        await player.post('/api/channels/join', {
          data: { channelId: channel.id, characterName },
        }),
      );
    }
    const room = { spaceId: space.id, channelId: channel.id, messages: [] as Message[] };
    for (let index = 1; index <= historyCount; index++) {
      const text = `Session note ${String(index).padStart(2, '0')}. The party waits by the harbor.`;
      room.messages.push(await postMessage(room, index % 2 === 0 ? reader : writer, text));
    }
    return room;
  } finally {
    await host.dispose();
  }
}

interface Room {
  spaceId: string;
  channelId: string;
  messages: Message[];
}

async function postMessage(room: Room, author: APIRequestContext, text: string) {
  return apiResult<Message>(
    await author.post('/api/messages/send', {
      data: {
        spaceId: room.spaceId,
        channelId: room.channelId,
        name: author === reader ? 'Alice' : 'Bob',
        text,
        entities: [{ type: 'Text', start: 0, len: text.length }],
        inGame: true,
      },
    }),
  );
}

async function openChat(
  browser: Browser,
  appUrl: string | undefined,
  account: APIRequestContext,
  room: Room,
  onConnected?: (socket: WebSocket) => void,
) {
  if (!appUrl) throw new Error('The Playwright project needs a base URL');
  const storageState = await account.storageState();
  storageState.origins.push({
    origin: appUrl,
    localStorage: [{ name: 'boluo-backend-config-v1', value: JSON.stringify(apiUrl) }],
  });
  const context = await browser.newContext({
    viewport: { width: 1050, height: 700 },
    locale: 'en-US',
    storageState,
  });
  context.setDefaultTimeout(10_000);
  contexts.push(context);
  const page = await context.newPage();
  const fragment = new URLSearchParams({
    route: room.spaceId,
    layout: JSON.stringify({ m: 'ms', main: { type: 'CHANNEL', channelId: room.channelId } }),
  });
  const connected = page.waitForEvent('websocket', (socket) =>
    socket.url().includes('/api/updates/connect?'),
  );
  await page.goto(`${appUrl}/en#${fragment}`);
  const socket = await connected;
  onConnected?.(socket);
  const latest = room.messages.at(-1);
  if (!latest) throw new Error('Expected channel history');
  await expect(messageRow(page, latest)).toBeVisible();
  await expectAtBottom(page);
  return page;
}

const list = (page: Page) => page.getByTestId('virtuoso-scroller');
const compose = (page: Page) => page.locator('.Compose textarea');
const messageRow = (page: Page, message: Message) =>
  list(page).locator(`[data-pos="${message.pos}"]`);
const preview = (page: Page, text: string) =>
  list(page).locator('[data-id]').filter({ hasText: text });

function draft(label: string, lines: number) {
  return Array.from(
    { length: lines },
    (_, index) =>
      `${label} ${index + 1}. The party examines the letter and debates whether to open it.`,
  ).join('\n');
}

function bottomGap(page: Page) {
  return list(page).evaluate((node) => node.scrollHeight - node.clientHeight - node.scrollTop);
}

async function expectAtBottom(page: Page) {
  await expect.poll(async () => Math.abs(await bottomGap(page))).toBeLessThanOrEqual(2);
}

async function fillDraft(page: Page, label: string, lines: number) {
  await compose(page).fill(draft(label, lines));
  await expect(preview(page, `${label} ${lines}.`)).toBeAttached();
  // A shorter draft keeps its first lines, so also wait for the line after its last to go.
  await expect(preview(page, `${label} ${lines + 1}.`)).toHaveCount(0);
}

async function sendDraft(page: Page) {
  const button = page.locator('.Compose').getByRole('button', { name: 'Send', exact: true });
  await expect(button).toBeEnabled();
  const [response] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/messages/send' &&
        response.request().method() === 'POST',
      { timeout: 8_000 },
    ),
    button.click(),
  ]);
  return apiResult<Message>(response);
}

async function scrollHistory(page: Page, minimumGap: number) {
  const box = await list(page).boundingBox();
  if (!box) throw new Error('The chat list is hidden');
  await page.mouse.move(box.x + box.width * 0.72, box.y + box.height / 2);
  for (let attempt = 0; attempt < 4; attempt++) {
    await page.mouse.wheel(0, -minimumGap);
    await scrollSettled(list(page));
    if ((await bottomGap(page)) >= minimumGap * 0.8) return;
  }
  expect(await bottomGap(page)).toBeGreaterThanOrEqual(minimumGap * 0.8);
}

async function scrollSettled(scroller: Locator) {
  await scroller.evaluate(
    (node) =>
      new Promise<void>((resolve, reject) => {
        let top = node.scrollTop;
        const started = performance.now();
        let changedAt = started;
        const frame = (now: number) => {
          if (top !== node.scrollTop) {
            top = node.scrollTop;
            changedAt = now;
          }
          if (now - changedAt >= 140) resolve();
          else if (now - started >= 4_000) reject(new Error('The chat list did not settle'));
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }),
  );
}

/** The first row visible at the top of the chat list and its distance from the top edge. */
function readingAnchor(page: Page) {
  return list(page).evaluate((node) => {
    const top = node.getBoundingClientRect().top;
    const rows = node.querySelectorAll('[data-item-index]');
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      const item = row.querySelector('[data-pos]');
      if (item && rect.bottom > top + 5) {
        return { pos: item.getAttribute('data-pos'), offset: Math.round(rect.top - top) };
      }
    }
    return null;
  });
}

async function expectSameAnchor(page: Page, expected: Awaited<ReturnType<typeof readingAnchor>>) {
  const actual = await readingAnchor(page);
  expect(actual?.pos).toBe(expected?.pos);
  // Fractional device pixels may round either way.
  expect(Math.abs((actual?.offset ?? 0) - (expected?.offset ?? 0))).toBeLessThanOrEqual(1);
}

test('follows a remote preview through text updates and narrower wrapping', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  for (const lines of [2, 10, 4, 14]) {
    await fillDraft(bob, 'Remote draft', lines);
    await expect(preview(alice, `Remote draft ${lines}.`)).toBeAttached();
    await expect(preview(alice, `Remote draft ${lines + 1}.`)).toHaveCount(0);
    await expectAtBottom(alice);
  }
  const draftRow = preview(alice, 'Remote draft 14.');
  const wideHeight = await draftRow.evaluate((node) => node.getBoundingClientRect().height);
  await alice.setViewportSize({ width: 660, height: 700 });
  await expect
    .poll(() => draftRow.evaluate((node) => node.getBoundingClientRect().height))
    .toBeGreaterThan(wideHeight);
  await expectAtBottom(alice);
});

test('keeps the drop position in a short list when a remote draft grows', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom(4);
  const bob = await openChat(browser, baseURL, writer, room);
  let socket: WebSocket | undefined;
  const alice = await openChat(browser, baseURL, reader, room, (connected) => {
    socket = connected;
  });
  if (!socket) throw new Error('Expected a chat WebSocket');
  await fillDraft(bob, 'Remote drag draft', 1);
  await expect(preview(alice, 'Remote drag draft 1.')).toBeAttached();
  await expectAtBottom(alice);

  const message = room.messages.at(-3)!;
  const last = room.messages.at(-1)!;
  const handle = messageRow(alice, message).locator('.cursor-grab[tabindex]');
  await expect(handle).toBeVisible();
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  let moveRequests = 0;
  alice.on('request', (entry) => {
    if (new URL(entry.url()).pathname === '/api/messages/move_between') moveRequests++;
  });

  const overlay = alice.locator('[data-lifting="true"]');
  await alice.bringToFront();
  await alice.mouse.move(x, y);
  await alice.mouse.down();
  try {
    await alice.mouse.move(x, y + 8);
    await expect(overlay).toBeVisible();
    const scrollTop = await list(alice).evaluate((node) => node.scrollTop);
    const lastBox = (await messageRow(alice, last).boundingBox())!;
    const expanded = socket.waitForEvent('framereceived', ({ payload }) =>
      payload.toString().includes('Remote drag draft 17.'),
    );
    await Promise.all([expanded, fillDraft(bob, 'Remote drag draft', 17)]);
    await alice.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const currentTop = await list(alice).evaluate((node) => node.scrollTop);
    const currentLast = (await messageRow(alice, last).boundingBox())!;
    expect(Math.abs(currentTop - scrollTop)).toBeLessThanOrEqual(2);
    expect(Math.abs(currentLast.y - lastBox.y)).toBeLessThanOrEqual(2);

    await alice.mouse.move(x, currentLast.y + currentLast.height * 0.75, { steps: 10 });
  } finally {
    await alice.mouse.up();
  }

  await expect(overlay).toHaveCount(0);
  await expect(preview(alice, 'Remote drag draft 17.')).toBeAttached();
  await expectAtBottom(alice);
  const savedPosition = async () =>
    (
      await apiResult<Message>(
        await reader.get('/api/messages/query', { params: { id: message.id } }),
      )
    ).pos;
  await expect.poll(savedPosition).toBeGreaterThan(last.pos);
  expect(moveRequests).toBe(1);
});

test('drops after a remote draft when the empty own preview has hidden', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(60_000);
  const room = await createRoom(4);
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  const ownPreview = list(alice).locator('[data-self=true]');
  await expect(ownPreview).toBeAttached();
  await fillDraft(bob, 'Remote drop target', 5);
  await alice.bringToFront();
  await compose(alice).blur();
  await expect(ownPreview).toHaveCount(0, { timeout: 25_000 });

  const remoteDraft = preview(alice, 'Remote drop target 5.');
  await expect(remoteDraft).toBeVisible();
  await expectAtBottom(alice);
  const previewPosition = Number(await remoteDraft.getAttribute('data-pos'));
  const message = room.messages.at(-3)!;
  const handle = messageRow(alice, message).locator('.cursor-grab[tabindex]');
  await expect(handle).toBeVisible();
  const box = (await handle.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const target = (await remoteDraft.boundingBox())!;

  await alice.mouse.move(x, y);
  await alice.mouse.down();
  try {
    await alice.mouse.move(x, y + 8);
    await expect(alice.locator('[data-lifting="true"]')).toBeVisible();
    await alice.mouse.move(x, target.y + target.height - 20, { steps: 14 });
  } catch (error) {
    await alice.mouse.up();
    throw error;
  }
  const [moveResponse] = await Promise.all([
    alice.waitForResponse(
      (entry) => new URL(entry.url()).pathname === '/api/messages/move_between',
    ),
    alice.mouse.up(),
  ]);
  await apiResult<boolean>(moveResponse);

  const sent = await sendDraft(bob);
  const moved = await apiResult<Message>(
    await reader.get('/api/messages/query', { params: { id: message.id } }),
  );
  expect(sent.pos).toBe(previewPosition);
  expect(moved.pos).toBeGreaterThan(sent.pos);
});

test('follows an oversized own draft and its confirmed send while another player types', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  await alice.setViewportSize({ width: 660, height: 640 });
  for (const lines of [3, 21, 4, 17]) {
    await fillDraft(alice, 'My draft', lines);
    await expectAtBottom(alice);
  }
  const ownPreview = preview(alice, 'My draft 17.');
  expect(await ownPreview.evaluate((node) => node.getBoundingClientRect().height)).toBeGreaterThan(
    await list(alice).evaluate((node) => node.clientHeight),
  );

  await fillDraft(bob, 'Second draft', 2);
  await expect(preview(alice, 'Second draft 2.')).toBeAttached();
  const sent = await sendDraft(alice);
  await fillDraft(bob, 'Second draft', 10);
  await expect(preview(alice, 'My draft 17.')).toHaveCount(0);
  await expect(messageRow(alice, sent)).toBeAttached();
  await expect(messageRow(bob, sent)).toBeAttached();
  await expect(preview(alice, 'Second draft 10.')).toBeAttached();
  await expectAtBottom(alice);
});

test('keeps following while switching an edit preview between original and draft', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  const original = room.messages.at(-1)!;
  await compose(bob).press('ArrowUp');
  await expect(compose(bob)).toHaveValue(original.text);
  const edited = Array.from({ length: 7 }, (_, index) => `Edited note line ${index + 1}`).join(
    '\n',
  );
  await compose(bob).fill(edited);
  await expect(preview(alice, 'Edited note line 7')).toBeAttached();
  await expectAtBottom(alice);

  const editPreview = list(alice).locator(`[data-id="${original.id}"]`);
  const toggle = editPreview.getByRole('button', { name: 'Editing; Show original' });
  const expandedHeight = await editPreview.evaluate((node) => node.getBoundingClientRect().height);
  for (const text of [original.text, 'Edited note line 7']) {
    const view = await list(alice).boundingBox();
    const control = await toggle.boundingBox();
    if (!view || !control) throw new Error('The edit toggle is hidden');
    expect(control.y).toBeGreaterThanOrEqual(view.y);
    expect(control.y + control.height).toBeLessThanOrEqual(view.y + view.height);
    await alice.mouse.click(control.x + control.width / 2, control.y + control.height / 2);
    await expect(editPreview).toContainText(text);
    await expectAtBottom(alice);
    if (text === original.text) {
      expect(
        await editPreview.evaluate((node) => node.getBoundingClientRect().height),
      ).toBeLessThan(expandedHeight);
    }
  }
});

test('keeps a partially visible own draft fully visible while typing in it', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const alice = await openChat(browser, baseURL, reader, room);
  await fillDraft(alice, 'My open draft', 5);
  await expectAtBottom(alice);
  await scrollHistory(alice, 136);
  const ownPreview = (lines: number) => preview(alice, `My open draft ${lines}.`);
  // Distances by which the draft extends past the top and bottom edges of the chat list.
  const draftOverflow = (lines: number) =>
    ownPreview(lines).evaluate((node) => {
      const scroller = node.closest('[data-testid="virtuoso-scroller"]');
      if (!scroller) throw new Error('The draft is outside the chat list');
      const view = scroller.getBoundingClientRect();
      const rect = node.getBoundingClientRect();
      return {
        above: view.top - rect.top,
        below: rect.bottom - (view.top + scroller.clientHeight),
      };
    });
  await expect(ownPreview(5)).toBeInViewport();
  expect((await draftOverflow(5)).below).toBeGreaterThan(20);

  const previousHeight = await list(alice).evaluate((node) => node.clientHeight);
  await alice.setViewportSize({ width: 1050, height: 620 });
  await expect
    .poll(() => list(alice).evaluate((node) => node.clientHeight))
    .toBeLessThan(previousHeight);
  await scrollSettled(list(alice));
  const fitted = await draftOverflow(5);
  expect(fitted.above).toBeLessThanOrEqual(2);
  expect(fitted.below).toBeLessThanOrEqual(2);

  await fillDraft(alice, 'My open draft', 12);
  await scrollSettled(list(alice));
  // Taller than the chat list, so aligned by its end, where typing happens.
  const tall = await draftOverflow(12);
  expect(tall.above).toBeGreaterThan(2);
  expect(tall.below).toBeLessThanOrEqual(2);

  // Without the editor focused, the draft is left as it is.
  await compose(alice).blur();
  await scrollHistory(alice, 136);
  await expect(ownPreview(12)).toBeInViewport();
  const top = await list(alice).evaluate((node) => node.scrollTop);
  await alice.setViewportSize({ width: 1050, height: 560 });
  await expect
    .poll(() => list(alice).evaluate((node) => node.clientHeight))
    .toBeLessThan(previousHeight - 80);
  await scrollSettled(list(alice));
  expect(await list(alice).evaluate((node) => node.scrollTop)).toBe(top);
});

test("keeps the reading anchor through another player's preview and send, then resumes with End", async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  await fillDraft(bob, 'Incoming draft', 2);
  await expect(preview(alice, 'Incoming draft 2.')).toBeAttached();
  await expectAtBottom(alice);
  await scrollHistory(alice, 420);
  const reading = await readingAnchor(alice);
  expect(reading).not.toBeNull();

  await fillDraft(bob, 'Incoming draft', 9);
  const sent = await sendDraft(bob);
  const unread = alice.locator('.GoBottomButton');
  await expect(unread).toContainText('1');
  await scrollSettled(list(alice));
  await expectSameAnchor(alice, reading);

  await list(alice).press('End');
  await expect(messageRow(alice, sent)).toBeAttached();
  await expectAtBottom(alice);
  await fillDraft(bob, 'After End', 11);
  await expect(preview(alice, 'After End 11.')).toBeAttached();
  await expectAtBottom(alice);
});

test('jumps to an offscreen search result from an empty filter while chat updates arrive', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom(64);
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  const target = room.messages[2]!;
  await expect(messageRow(alice, target)).toHaveCount(0);

  const more = alice.locator('.ChannelHeaderMoreButton button');
  await more.click();
  await alice.locator('.ChannelHeaderFilter select').selectOption('OOC');
  await expect(list(alice).locator('[data-pos]')).toHaveCount(0);
  await more.click();

  await alice.getByRole('button', { name: 'Search messages', exact: true }).click();
  const keyword = alice.getByPlaceholder('Search messages', { exact: true });
  await keyword.fill('Session note 03.');
  await keyword.press('Enter');
  const result = alice.getByRole('button', { name: /Session note 03\./ });
  await expect(result).toBeVisible();
  await result.click();
  await fillDraft(bob, 'During search', 9);
  await sendDraft(bob);
  await expect(messageRow(alice, target)).toBeInViewport({ ratio: 0.9 });
  await scrollSettled(list(alice));
  await expect(messageRow(alice, target)).toBeInViewport({ ratio: 0.9 });
  expect(await bottomGap(alice)).toBeGreaterThan(300);
});

test('resumes following when a taller viewport brings a detached reader to the bottom', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  await fillDraft(bob, 'Before viewport growth', 7);
  await expect(preview(alice, 'Before viewport growth 7.')).toBeAttached();
  await expectAtBottom(alice);
  await scrollHistory(alice, 60);
  expect(await bottomGap(alice)).toBeLessThan(160);

  const previousHeight = await list(alice).evaluate((node) => node.clientHeight);
  await alice.setViewportSize({ width: 1050, height: 860 });
  await expect
    .poll(() => list(alice).evaluate((node) => node.clientHeight))
    .toBeGreaterThan(previousHeight);
  await expectAtBottom(alice);
  await fillDraft(bob, 'After viewport growth', 11);
  await expect(preview(alice, 'After viewport growth 11.')).toBeAttached();
  await expectAtBottom(alice);
});

test('resumes following after scrolling back to the bottom with the mouse wheel', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  await scrollHistory(alice, 320);

  await fillDraft(bob, 'While away', 6);
  await expect(preview(alice, 'While away 6.')).toBeAttached();
  await scrollSettled(list(alice));
  expect(await bottomGap(alice)).toBeGreaterThan(200);

  const box = await list(alice).boundingBox();
  if (!box) throw new Error('The chat list is hidden');
  await alice.mouse.move(box.x + box.width * 0.72, box.y + box.height / 2);
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt === 1) {
      await fillDraft(bob, 'While returning', 10);
    }
    await alice.mouse.wheel(0, 400);
    await scrollSettled(list(alice));
    if (Math.abs(await bottomGap(alice)) <= 2) break;
  }
  await expectAtBottom(alice);

  await fillDraft(bob, 'After wheel return', 15);
  await expect(preview(alice, 'After wheel return 15.')).toBeAttached();
  await expectAtBottom(alice);
});

test('returns to the bottom and resumes following when switching channel filters', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  await scrollHistory(alice, 320);
  expect(await bottomGap(alice)).toBeGreaterThan(200);

  await alice.locator('.ChannelHeaderMoreButton button').click();
  const filterSelect = alice.locator('.ChannelHeaderFilter select');
  await expect(filterSelect).toBeVisible();
  await filterSelect.selectOption('IN_GAME');
  await expectAtBottom(alice);

  await fillDraft(bob, 'After filter switch', 12);
  await expect(preview(alice, 'After filter switch 12.')).toBeAttached();
  await expectAtBottom(alice);
});

test('handles ArrowUp and End when focus is on a child link inside the chat list', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);

  await compose(bob).fill('Check https://example.test for details');
  const sent = await sendDraft(bob);
  const link = messageRow(alice, sent).getByRole('link', { name: 'https://example.test' });
  await expect(link).toBeInViewport();
  await expectAtBottom(alice);

  await alice.bringToFront();
  await link.focus();
  await expect(link).toBeFocused();
  await expect(async () => {
    await alice.keyboard.press('ArrowUp');
    await expect.poll(() => bottomGap(alice), { timeout: 500 }).toBeGreaterThan(20);
  }).toPass({ timeout: 8_000 });
  await scrollSettled(list(alice));

  const reading = await readingAnchor(alice);
  await fillDraft(bob, 'While detached via child focus', 8);
  await expect(preview(alice, 'While detached via child focus 8.')).toBeAttached();
  await scrollSettled(list(alice));
  await expectSameAnchor(alice, reading);

  await link.focus();
  await alice.keyboard.press('End');
  await expectAtBottom(alice);

  await fillDraft(bob, 'After End on child focus', 12);
  await expect(preview(alice, 'After End on child focus 12.')).toBeAttached();
  await expectAtBottom(alice);
});

test('keeps following when the content is briefly shorter right after focus moves in the list', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  await scrollSettled(list(alice));

  const clamped = await list(alice).evaluate((node) => {
    const items = node.querySelectorAll<HTMLElement>('[data-item-index]');
    const last = items[items.length - 1];
    if (!last) throw new Error('The chat list is empty');
    // Focus on a visible message does not scroll, so it is no sign of the reader scrolling.
    last.tabIndex = -1;
    last.focus();
    const before = node.scrollTop;
    last.style.display = 'none';
    // Reading the position lays out the shorter content, which clamps the position.
    const during = node.scrollTop;
    last.style.display = '';
    return before - during;
  });
  expect(clamped).toBeGreaterThan(20);

  await fillDraft(bob, 'After the brief layout change', 9);
  await expect(preview(alice, 'After the brief layout change 9.')).toBeAttached();
  await expectAtBottom(alice);
});

test('detaches when focus moves to an earlier message and the browser scrolls to it', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  await compose(bob).fill('Check https://example.test for details');
  const linked = await sendDraft(bob);
  for (let index = 1; index <= 4; index++) {
    await postMessage(room, writer, draft(`Later note ${index}`, 4));
  }
  const alice = await openChat(browser, baseURL, reader, room);
  const link = messageRow(alice, linked).getByRole('link', { name: 'https://example.test' });
  await expect(link).toBeAttached();
  await expect(link).not.toBeInViewport();

  // Focusing an element scrolls it into view without any scroll input.
  await link.evaluate((node) => (node as HTMLElement).focus());
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport();
  await scrollSettled(list(alice));
  const reading = await readingAnchor(alice);

  await fillDraft(bob, 'While reading the link', 9);
  await expect(preview(alice, 'While reading the link 9.')).toBeAttached();
  await scrollSettled(list(alice));
  await expectSameAnchor(alice, reading);
  await expect(link).toBeInViewport();
});

test('returns to the bottom when sending a new message while reading history', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);
  await scrollHistory(alice, 320);

  await fillDraft(alice, 'Sent from history', 3);
  const sent = await sendDraft(alice);
  await expect(messageRow(alice, sent)).toBeAttached();
  await expectAtBottom(alice);

  await fillDraft(bob, 'After my message', 10);
  await expect(preview(alice, 'After my message 10.')).toBeAttached();
  await expectAtBottom(alice);
});

test('keeps the reading position when submitting an edit while reading history', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom();
  const alice = await openChat(browser, baseURL, reader, room);
  await scrollHistory(alice, 420);
  const reading = await readingAnchor(alice);
  expect(reading).not.toBeNull();

  const mine = room.messages.at(-2)!;
  await compose(alice).press('ArrowUp');
  await expect(compose(alice)).toHaveValue(mine.text);
  await compose(alice).fill(`${mine.text} Edited.`);
  const button = alice.locator('.Compose').getByRole('button', { name: 'Edit', exact: true });
  await expect(button).toBeEnabled();
  const [response] = await Promise.all([
    alice.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === '/api/messages/edit' &&
        response.request().method() === 'PATCH',
    ),
    button.click(),
  ]);
  await apiResult<Message>(response);
  await expect(messageRow(alice, mine)).toContainText('Edited.');
  await scrollSettled(list(alice));
  await expectSameAnchor(alice, reading);
  expect(await bottomGap(alice)).toBeGreaterThan(300);
});

test('scrolling during a jump to a search result ends the jump state', async ({
  browser,
  baseURL,
}) => {
  const room = await createRoom(64);
  const bob = await openChat(browser, baseURL, writer, room);
  const alice = await openChat(browser, baseURL, reader, room);

  await alice.getByRole('button', { name: 'Search messages', exact: true }).click();
  const keyword = alice.getByPlaceholder('Search messages', { exact: true });
  await keyword.fill('Session note 03.');
  await keyword.press('Enter');
  const result = alice.getByRole('button', { name: /Session note 03\./ });
  await expect(result).toBeVisible();
  const box = await list(alice).boundingBox();
  if (!box) throw new Error('The chat list is hidden');
  await result.click();
  await alice.mouse.move(box.x + box.width * 0.72, box.y + box.height / 2);
  await alice.mouse.wheel(0, -200);
  await scrollSettled(list(alice));

  // The jump is over: the bottom is offered again and a new message is not followed. The list may
  // still reach the search result, as browsers keep animating the jump's smooth scroll through
  // input.
  const button = alice.locator('.GoBottomButton');
  await expect(button).toBeVisible();
  const reading = await readingAnchor(alice);
  await fillDraft(bob, 'After the interrupted jump', 6);
  await sendDraft(bob);
  await expect(button).toContainText('1');
  await scrollSettled(list(alice));
  await expectSameAnchor(alice, reading);

  await button.click();
  await expectAtBottom(alice);
  await fillDraft(bob, 'After returning', 9);
  await expect(preview(alice, 'After returning 9.')).toBeAttached();
  await expectAtBottom(alice);
});
