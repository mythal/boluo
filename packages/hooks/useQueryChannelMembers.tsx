import type { ApiError, ChannelMembers } from '@boluo/api';
import { get } from '@boluo/api-browser';
import useSWR, {
  unstable_serialize,
  type Cache,
  type SWRConfiguration,
  type SWRResponse,
} from 'swr';
import { sleep } from '@boluo/utils/async';
import { unwrap } from '@boluo/utils/result';

export const channelMembersKey = (channelId: string) =>
  ['/channels/members' as const, channelId] as const;

export const getCachedChannelMembers = (
  cache: Cache<unknown>,
  channelId: string,
): ChannelMembers | undefined => {
  const entry = cache.get(unstable_serialize(channelMembersKey(channelId)));
  if (entry == null || typeof entry !== 'object' || !('data' in entry)) return undefined;
  return entry.data as ChannelMembers | undefined;
};

export const useQueryChannelMembers = (
  channelId: string | null | undefined,
  spaceId?: string,
  config?: SWRConfiguration<ChannelMembers, ApiError>,
): SWRResponse<ChannelMembers, ApiError> => {
  const key = channelId ? channelMembersKey(channelId) : null;
  return useSWR<ChannelMembers, ApiError, typeof key>(
    key,
    async ([path, id]) => {
      const result = await get(path, { id, spaceId });
      if (result.isErr) {
        if (result.err.code === 'FETCH_FAIL') {
          await sleep(20);
          return await get(path, { id, spaceId }).then(unwrap);
        }
        throw result.err;
      }
      return result.some;
    },
    config,
  );
};
