import type { ApiError, Channel } from '@boluo/api';
import { post } from '@boluo/api-browser';
import useSWRMutation from 'swr/mutation';

export const useUnarchiveChannel = (channelId: string) => {
  const key = ['/channels/query', channelId] as const;
  return useSWRMutation<Channel, ApiError, typeof key>(
    key,
    async ([, channelId]) => {
      const result = await post('/channels/edit', null, {
        channelId,
        name: null,
        topic: null,
        defaultDiceType: null,
        defaultRollCommand: null,
        isPublic: null,
        isDocument: null,
        isArchived: false,
        type: null,
      });
      return result.unwrap();
    },
    { populateCache: (channel) => channel, revalidate: false },
  );
};
