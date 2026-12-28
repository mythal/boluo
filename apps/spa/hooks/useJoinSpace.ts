import { type ApiError, type SpaceWithMember } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { unwrap } from '@boluo/utils/result';
import { useSWRConfig } from 'swr';
import useSWRMutation from 'swr/mutation';

export const useJoinSpace = (spaceId: string) => {
  const { mutate } = useSWRConfig();
  const key = ['/spaces/my_space_member', spaceId] as const;
  return useSWRMutation<SpaceWithMember, ApiError, typeof key>(
    key,
    ([_, spaceId]) => post('/spaces/join', { spaceId }, {}).then(unwrap),
    {
      onSuccess: () => {
        void mutate(['/spaces/members', spaceId]);
      },
    },
  );
};
