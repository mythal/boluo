import type { ApiError, User } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { type Result } from '@boluo/utils/result';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';

export const useQueryUser = (
  userId: string | null | undefined,
  config?: SWRConfiguration<User, ApiError>,
): SWRResponse<User, ApiError> => {
  const key = userId ? (['/users/query', userId] as const) : null;
  return useSWR<User, ApiError, typeof key>(
    key,
    async ([path, id]): Promise<User> => {
      const result: Result<User | null, ApiError> = await get(path, { id });
      if (result.isErr) {
        throw result.err;
      } else if (result.some == null) {
        const userNotFound: ApiError = { code: 'NOT_FOUND', message: `User (${id}) not found` };
        throw userNotFound;
      } else {
        return result.some;
      }
    },
    config,
  );
};
