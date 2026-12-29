import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type {
  ChannelWithMaybeMember,
  Message,
  SpaceWithMember,
} from '../../packages/types/bindings';
import { apiUrl } from './environment';
import { apiResult } from './player';

export interface Room {
  spaceId: string;
  channelId: string;
}

export async function createSpace(
  host: APIRequestContext,
  { spaceName, channelName }: { spaceName: string; channelName: string },
): Promise<Room> {
  const { space } = await apiResult<SpaceWithMember>(
    await host.post('/api/spaces/create', {
      data: {
        name: spaceName,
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
  return { spaceId: space.id, channelId: channel.id };
}

export function roomUrl(appUrl: string | undefined, { spaceId, channelId }: Room): string {
  if (!appUrl) throw new Error('The Playwright project needs a base URL');
  return `${appUrl}/en#${new URLSearchParams({ route: spaceId, m: `c.${channelId}` })}`;
}

export async function joinRoom(
  host: APIRequestContext,
  player: APIRequestContext,
  { spaceId, channelId }: Room,
  characterName: string,
) {
  const token = await apiResult<string>(
    await host.get('/api/spaces/token', { params: { id: spaceId } }),
  );
  await apiResult(await player.post('/api/spaces/join', { params: { spaceId, token }, data: {} }));
  await apiResult(await player.post('/api/channels/join', { data: { channelId, characterName } }));
}

export async function openRoom(
  page: Page,
  appUrl: string | undefined,
  player: APIRequestContext,
  room: Room,
) {
  await page.context().addCookies((await player.storageState()).cookies);
  await page.addInitScript(
    (url) => localStorage.setItem('boluo-backend-config-v1', JSON.stringify(url)),
    apiUrl,
  );
  await page.goto(roomUrl(appUrl, room));
  await compose(page).click();
}

export const compose = (page: Page) => page.locator('.Compose textarea');

export async function sendDraft(page: Page): Promise<Message> {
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
