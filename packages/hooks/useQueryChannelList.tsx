import type { ApiError, ChannelWithMaybeMember } from '@boluo/api';
import { get } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import useSWR, { type SWRConfiguration, type SWRResponse, useSWRConfig } from 'swr';

export const useQueryChannelList = (
  spaceId: string | null | undefined,
  config?: SWRConfiguration<ChannelWithMaybeMember[], ApiError>,
): SWRResponse<ChannelWithMaybeMember[], ApiError> => {
  const { mutate } = useSWRConfig();
  const key = spaceId ? (['/channels/by_space', spaceId] as const) : null;
  return useSWR<ChannelWithMaybeMember[], ApiError, typeof key>(
    key,
    ([path, id]) => get(path, { id }).then(unwrap),
    {
      ...config,
      onSuccess: (channels, swrKey, swrConfig) => {
        void Promise.all(
          channels.map(({ channel }) =>
            mutate(['/channels/query', channel.id], channel, { revalidate: false }),
          ),
        );
        config?.onSuccess?.(channels, swrKey, swrConfig);
      },
    },
  );
};
