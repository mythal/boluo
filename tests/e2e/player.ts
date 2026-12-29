import { randomUUID } from 'node:crypto';
import { expect, request, type APIResponse } from '@playwright/test';
import { apiUrl } from './environment';

export async function apiResult<T>(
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

export async function registerPlayer(nickname: string) {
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
