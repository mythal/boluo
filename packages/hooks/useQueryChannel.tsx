import type { ApiError, Channel } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type SWRConfiguration, type SWRResponse } from 'swr';

export const useQueryChannel = (
  channelId: string | null | undefined,
  spaceId?: string,
  config?: SWRConfiguration<Channel, ApiError>,
): SWRResponse<Channel, ApiError> => {
  const key = channelId ? (['/channels/query', channelId] as const) : null;
  return useSWR<Channel, ApiError, typeof key>(
    key,
    ([path, id]) => get(path, { id, spaceId }).then(unwrap),
    config,
  );
};
