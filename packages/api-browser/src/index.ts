import {
  appFetch,
  type Get,
  makeUri,
  type Patch,
  type Post,
  type Put,
  type RequestLimits,
} from '@boluo/api';
import { atom } from 'jotai';
import { store } from '@boluo/store';
import type { Result } from '@boluo/utils/result';
import { isCrossOrigin, isEmbedded } from '@boluo/utils/browser';
import { type ApiError } from '@boluo/api/errors';
import type { LoginReturn, Media } from '@boluo/types/bindings';
import type { StringKeyOf } from '@boluo/types';
import { originMap } from '@boluo/api/origin-map';

export const backendUrlAtom = atom('');

export const getDefaultBaseUrl = (): string => {
  const origin = window.location.origin;
  for (const [key, value] of Object.entries(originMap)) {
    if (origin.endsWith(key)) {
      return value;
    }
  }
  return origin;
};

export const apiUrlAtom = atom((get) => {
  const url = get(backendUrlAtom).trim() || '';
  if (url === '') {
    return `${getDefaultBaseUrl()}/api`;
  } else if (url.endsWith('/api')) {
    return url;
  } else if (url.endsWith('/')) {
    return url + 'api';
  } else {
    return url + '/api';
  }
});

const TOKEN_KEY = 'BOLUO_TOKEN_V1';
const FARO_SESSION_ID_HEADER = 'X-Faro-Session-ID';
const MAX_FARO_SESSION_ID_LENGTH = 128;

let faroSessionIdProvider: (() => string | null | undefined) | undefined;

export function setFaroSessionIdProvider(
  provider: (() => string | null | undefined) | undefined,
): void {
  faroSessionIdProvider = provider;
}

export function withFaroSessionId(params: RequestInit = {}): RequestInit {
  const headers = new Headers(params.headers || {});
  const faroSessionId = faroSessionIdProvider?.();
  if (faroSessionId && faroSessionId.length <= MAX_FARO_SESSION_ID_LENGTH) {
    headers.set(FARO_SESSION_ID_HEADER, faroSessionId);
  }
  return { ...params, headers };
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY) || null;
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

function addToken(params: RequestInit): RequestInit {
  const paramsWithSession = withFaroSessionId(params);
  const headers = new Headers(paramsWithSession.headers);
  const token = getToken();
  if (token) {
    headers.set('Authorization', token);
  }
  // headers.set('Authorization', `Bearer ${token}`);
  return { ...paramsWithSession, headers };
}

export function setToken(token: unknown): void {
  if (typeof token !== 'string') {
    return;
  }
  localStorage.setItem(TOKEN_KEY, token);
}

export function get<P extends StringKeyOf<Get>>(
  path: P,
  query: Get[P]['query'],
  { apiUrl, ...limits }: RequestLimits & { readonly apiUrl?: string } = {},
): Promise<Result<Get[P]['result'], ApiError>> {
  const baseUrl = apiUrl || store.get(apiUrlAtom);
  const url = makeUri(baseUrl, path, query);

  const params: RequestInit = addToken({ credentials: 'include' });
  return appFetch(url, params, limits);
}

const headers = new Headers({
  'Content-Type': 'application/json',
});

export async function post<P extends StringKeyOf<Post>>(
  path: P,
  query: Post[P]['query'],
  payload: Post[P]['payload'],
  limits?: RequestLimits,
): Promise<Result<Post[P]['result'], ApiError>> {
  const baseUrl = store.get(apiUrlAtom);
  const url = makeUri(baseUrl, path, query);
  const params: RequestInit = addToken({
    credentials: 'include',
    headers,
    cache: 'no-cache',
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return appFetch(url, params, limits);
}

export async function put<P extends StringKeyOf<Put>>(
  path: P,
  query: Put[P]['query'],
  payload: Put[P]['payload'],
): Promise<Result<Put[P]['result'], ApiError>> {
  const baseUrl = store.get(apiUrlAtom);
  const url = makeUri(baseUrl, path, query);
  const params: RequestInit = addToken({
    credentials: 'include',
    headers,
    cache: 'no-cache',
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return appFetch(url, params);
}

export const AUTH_BROADCAST_CHANNEL = 'boluo:auth';

export function notifyAuthChanged(): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(AUTH_BROADCAST_CHANNEL);
  channel.postMessage('changed');
  channel.close();
}

export async function login(
  username: string,
  password: string,
): Promise<Result<LoginReturn, ApiError>> {
  // Cookies are SameSite=Lax, so browsers do not store or send them in a cross-site frame.
  const withToken = isCrossOrigin() || isEmbedded();
  const result = await post('/users/login', null, { password, username, withToken });
  if (result.isOk) {
    if (result.some.token) setToken(result.some.token);
    notifyAuthChanged();
  }
  return result;
}

export function patch<P extends StringKeyOf<Patch>>(
  path: P,
  query: Patch[P]['query'],
  payload: Patch[P]['payload'],
): Promise<Result<Patch[P]['result'], ApiError>> {
  const baseUrl = store.get(apiUrlAtom);
  const url = makeUri(baseUrl, path, query);
  const params: RequestInit = addToken({
    credentials: 'include',
    headers,
    cache: 'no-cache',
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return appFetch(url, params);
}

/** Sends a file through the server instead of straight to the storage. */
export function uploadMedia(file: Blob, filename: string): Promise<Result<Media, ApiError>> {
  const baseUrl = store.get(apiUrlAtom);
  const query = { filename, mimeType: file.type, size: file.size };
  const params = addToken({ credentials: 'include', method: 'POST', body: file });
  return appFetch(makeUri(baseUrl, '/media/upload', query), params);
}

export function mediaUrl(id: string, download = false): string {
  const baseUrl = store.get(apiUrlAtom);
  return makeUri(baseUrl, '/media/get', { download, id });
}

export function mediaHead(id: string): Promise<Response> {
  const baseUrl = store.get(apiUrlAtom);
  const url = makeUri(baseUrl, '/media/get', { id });
  return fetch(
    url,
    addToken({
      method: 'HEAD',
      credentials: 'include',
    }),
  );
}
