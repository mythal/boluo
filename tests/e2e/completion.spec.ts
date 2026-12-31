import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { Character, Entry, User } from '../../packages/types/bindings';
import { apiResult, registerPlayer } from './player';
import { compose, createSpace, joinRoom, openRoom, type Room, sendDraft } from './room';

let host: APIRequestContext;
let guest: APIRequestContext;
let room: Room;
let health: Entry;

test.beforeAll(async () => {
  host = await registerPlayer('Alice');
  guest = await registerPlayer('Bob');
  room = await createSpace(host, { spaceName: 'Completion E2E', channelName: 'Session' });
  await joinRoom(host, guest, room, 'Robin');
  const { spaceId, channelId } = room;
  const character = await apiResult<Character>(
    await host.post('/api/characters/create', {
      data: {
        spaceId,
        name: 'Dora',
        key: 'dora',
        accessPolicy: 'PUBLIC',
        accessChannelId: null,
      },
    }),
  );
  await apiResult(
    await host.post('/api/channels/edit_member', {
      data: { channelId, characterId: character.id },
    }),
  );
  health = await apiResult<Entry>(
    await host.post('/api/entries/create', {
      data: {
        spaceId,
        scopeId: character.scopeId,
        key: 'Health',
        referenceDocumentId: null,
        components: {
          'core/counter': {
            payloadType: 'JSON',
            schemaVersion: 1,
            data: { value: 10, min: null, max: null },
          },
        },
        messageId: null,
      },
    }),
  );
});

test.afterAll(() => Promise.all([host?.dispose(), guest?.dispose()]));

const popover = (page: Page, name: string) => page.getByRole('group', { name, exact: true });

test('commands, whisper targets and states can be completed and sent', async ({
  page,
  baseURL,
}) => {
  const { id: guestId, username } = await apiResult<User>(await guest.get('/api/users/query_self'));
  await openRoom(page, baseURL, host, room);

  await page.keyboard.type('.m');
  await expect(popover(page, 'Common commands')).toBeVisible();
  await page.keyboard.type(' waves');
  await expect(compose(page)).toHaveValue('.me waves');
  expect(await sendDraft(page)).toMatchObject({ isAction: true });

  await compose(page).fill('');
  await page.keyboard.type('.h @ro');
  await expect(popover(page, 'Whisper to …').getByRole('button', { name: 'Robin' })).toBeVisible();
  await page.keyboard.type(';They are lying');
  await expect(compose(page)).toHaveValue(`.h @${username}; They are lying`);
  expect(await sendDraft(page)).toMatchObject({ whisperToUsers: [guestId] });

  await compose(page).fill('');
  await page.keyboard.type('.st he');
  await expect(
    popover(page, 'Character states').getByRole('button', { name: 'Health' }),
  ).toBeVisible();
  await page.keyboard.type(' -3');
  await expect(compose(page)).toHaveValue('.st Health -3');
  await sendDraft(page);
  const savedHealth = async () => {
    const { components } = await apiResult<Entry>(
      await host.get('/api/entries/query', {
        params: { spaceId: room.spaceId, scopeId: health.scopeId, entryId: health.id },
      }),
    );
    return components['core/counter'];
  };
  await expect.poll(savedHealth).toMatchObject({ data: { value: 7 } });
});
