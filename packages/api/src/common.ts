import type { Result } from '@boluo/utils/result';
import { Err, Ok } from '@boluo/utils/result';
import { type FetchFailError, type NotJsonError, type UnexpectedError } from './error-types';
import { type ApiError } from './errors';
import { isAppResponse } from './request';

export interface RequestLimits {
  readonly signal?: AbortSignal;
  /**
   * Cancels the request when the server sends nothing for this long, so that a slow download may
   * take its time. Sending the request counts as waiting. Without it, a lost request may never end.
   */
  readonly stalledAfterMs?: number;
}

const readText = async (response: Response, onChunk: () => void): Promise<string> => {
  if (response.body === null) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    onChunk();
    text += decoder.decode(value, { stream: true });
  }
};

const fetchText = async (
  url: string,
  params: RequestInit,
  { signal, stalledAfterMs }: RequestLimits,
): Promise<{ response: Response; body: string }> => {
  if (stalledAfterMs === undefined) {
    const response = await fetch(url, { ...params, signal });
    return { response, body: await response.text() };
  }
  const abort = new AbortController();
  const cancel = () => abort.abort(signal?.reason);
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expectMore = () => {
    clearTimeout(timer);
    timer = setTimeout(() => abort.abort(new Error('The request stalled')), stalledAfterMs);
  };
  expectMore();
  try {
    const response = await fetch(url, { ...params, signal: abort.signal });
    expectMore();
    return { response, body: await readText(response, expectMore) };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
};

export async function appFetch<T>(
  url: string,
  params: RequestInit,
  limits: RequestLimits = {},
): Promise<Result<T, ApiError>> {
  let response: Response;
  let body: string;
  try {
    ({ response, body } = await fetchText(url, params, limits));
  } catch (cause) {
    const error: FetchFailError = { code: 'FETCH_FAIL', cause };
    return new Err(error);
  }
  if (response.headers.get('content-type') !== 'application/json') {
    const error: NotJsonError = {
      code: 'NOT_JSON',
      cause: new Error('Response is not JSON'),
      body,
    };
    return new Err(error);
  }

  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch (cause) {
    const error: NotJsonError = { code: 'NOT_JSON', cause, body };
    return new Err(error);
  }
  if (isAppResponse(data)) {
    if (data.isOk) {
      return new Ok(data.ok as T);
    } else {
      return new Err(data.err);
    }
  } else {
    const error: UnexpectedError = {
      code: 'UNEXPECTED',
      message: 'Got incorrect data from the server',
      context: data || 'Empty data',
    };
    return new Err(error);
  }
}
