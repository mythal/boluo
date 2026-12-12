import { type Channel } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { useSetAtom } from 'jotai';
import { type FC, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import useSWRMutation from 'swr/mutation';
import type { MutationFetcher } from 'swr/mutation';
import { Button } from '@boluo/ui/Button';
import { type Empty } from '@boluo/types';
import { neverMind } from '@boluo/utils/function';
import { paneWorkspaceAtom } from '../../state/view.atoms';
import type { PaneData } from '../../state/view.types';

interface Props {
  channelId: string;
  channelName: string;
}

const deleteChannel: MutationFetcher<Channel, [string, string], Empty> = async ([_, channelId]) => {
  const result = await post('/channels/delete', { id: channelId }, {});
  return result.unwrap();
};

const matchesChannel =
  (channelId: string) =>
  (pane: PaneData): boolean => {
    switch (pane.type) {
      case 'CHANNEL':
      case 'CHANNEL_SETTINGS':
      case 'CHANNEL_TOPIC':
      case 'CHANNEL_EXPORT':
        return pane.channelId === channelId;
      default:
        return false;
    }
  };

export const DeleteChannel: FC<Props> = ({ channelId, channelName }) => {
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const { trigger } = useSWRMutation<Channel, Empty, [string, string], Empty>(
    ['/channels/query', channelId],
    deleteChannel,
    {
      onSuccess: () => {
        dispatch({ type: 'CLOSE_MATCHING', predicate: matchesChannel(channelId) });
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
