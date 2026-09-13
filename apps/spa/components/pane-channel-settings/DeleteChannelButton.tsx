import { type Channel } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { type FC, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import useSWRMutation from 'swr/mutation';
import type { MutationFetcher } from 'swr/mutation';
import { Button } from '@boluo/ui/Button';
import { type Empty } from '@boluo/types';
import { neverMind } from '@boluo/utils/function';
import { usePaneActions } from '../../hooks/usePaneActions';

interface Props {
  channelId: string;
  channelName: string;
}

const deleteChannel: MutationFetcher<Channel, [string, string], Empty> = async ([_, channelId]) => {
  const result = await post('/channels/delete', { id: channelId }, {});
  return result.unwrap();
};

export const DeleteChannel: FC<Props> = ({ channelId, channelName }) => {
  const { closePanesByTargets } = usePaneActions();
  const { trigger } = useSWRMutation<Channel, Empty, [string, string], Empty>(
    ['/channels/query', channelId],
    deleteChannel,
    {
      onSuccess: () => {
        closePanesByTargets([
          { type: 'CHANNEL', channelId },
          { type: 'CHANNEL_SETTINGS', channelId },
          { type: 'CHANNEL_TOPIC', channelId },
          { type: 'CHANNEL_EXPORT', channelId },
        ]);
      },
    },
  );
  const confirm = useCallback(() => {
    void trigger({}).catch(neverMind);
  }, [trigger]);
  return (
    <div>
      <FormattedMessage
        defaultMessage='Are you sure you want to delete the "{channelName}" channel?'
        values={{ channelName }}
      />
      <div className="flex justify-end gap-1 pt-3">
        <Button type="button" variant="danger" onClick={confirm}>
          <FormattedMessage defaultMessage="Delete" />
        </Button>
      </div>
    </div>
  );
};
