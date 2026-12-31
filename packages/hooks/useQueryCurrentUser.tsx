import type { ApiError, User } from '@boluo/api';
import { get } from '@boluo/api-browser';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';
import { sleep } from '@boluo/utils/async';
import { type Result } from '@boluo/utils/result';

export const currentUserKey = ['/users/query', null] as const;

export const isCurrentUserKey = (key: unknown): boolean =>
  Array.isArray(key) && key[0] === currentUserKey[0] && key[1] === null;

export const useQueryCurrentUser = (
  config?: SWRConfiguration<User | null, ApiError>,
): SWRResponse<User | null, ApiError> => {
  return useSWR(
    currentUserKey,
    async ([path]): Promise<User | null> => {
      let result: Result<User | null, ApiError> = await get(path, { id: null });
      if (result.isErr && result.err.code === 'FETCH_FAIL') {
        await sleep(10);
        result = await get(path, { id: null });
      }
      return result.unwrap();
    },
    config,
  );
};

/** `null` for a guest, `undefined` while it is not known who is logged in. */
export const useCurrentUserId = (): string | null | undefined => {
  const { data: user } = useQueryCurrentUser();
  return user === undefined ? undefined : (user?.id ?? null);
};
