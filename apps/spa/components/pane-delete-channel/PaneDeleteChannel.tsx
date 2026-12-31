import type { ApiError, Channel } from '@boluo/api';
import { post } from '@boluo/api-browser';
import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import Trash from '@boluo/icons/Trash';
import type { Empty } from '@boluo/types';
import { Button } from '@boluo/ui/Button';
import { neverMind } from '@boluo/utils/function';
import { useSetAtom } from 'jotai';
import { type FC, useCallback } from 'react';
import { FormattedMessage } from 'react-intl';
import { useSWRConfig } from 'swr';
import useSWRMutation, { type MutationFetcher } from 'swr/mutation';
import { usePaneClose } from '../../hooks/usePaneClose';
import { paneWorkspaceAtom } from '../../state/view.atoms';
import { ErrorDisplay } from '../ErrorDisplay';
import { PaneBox } from '../PaneBox';
import { usePreventModalDismiss } from '../pane/ModalPaneLayer';
import { PaneFailed } from '../pane-failed/PaneFailed';
import { PaneFooterBox } from '../PaneFooterBox';
import { PaneHeaderBox } from '../PaneHeaderBox';
import { PaneLoading } from '../PaneLoading';

const deleteChannel: MutationFetcher<Channel, [string, string], Empty> = async ([_, channelId]) => {
  const result = await post('/channels/delete', { id: channelId }, {});
  return result.unwrap();
};

const PaneDeleteChannelBody: FC<{ channel: Channel }> = ({ channel }) => {
  const closePane = usePaneClose();
  const dispatch = useSetAtom(paneWorkspaceAtom);
  const { mutate } = useSWRConfig();

  const { trigger, isMutating, error } = useSWRMutation<Channel, ApiError, [string, string], Empty>(
    ['/channels/delete', channel.id],
    deleteChannel,
    {
      onSuccess: () => {
        void mutate(['/channels/by_space', channel.spaceId]);
        void mutate(['/channels/query', channel.id], undefined, { revalidate: false });
        dispatch({
          type: 'CLOSE_MATCHING',
          predicate: (pane) => 'channelId' in pane && pane.channelId === channel.id,
        });
      },
    },
  );
  usePreventModalDismiss(isMutating);

  const handleConfirm = useCallback(() => {
    void trigger({}).catch(neverMind);
  }, [trigger]);

  return (
    <PaneBox
      header={
        <PaneHeaderBox icon={<Trash />}>
          <FormattedMessage defaultMessage="Delete Channel" />
        </PaneHeaderBox>
      }
    >
      {error && (
        <div className="px-pane pt-2">
          <ErrorDisplay type="banner" error={error} />
        </div>
      )}
      <div className="p-pane text-sm">
        <FormattedMessage
          defaultMessage='Are you sure you want to delete the "{channelName}" channel?'
          values={{ channelName: channel.name }}
        />{' '}
        <span className="font-semibold">
          <FormattedMessage defaultMessage="This cannot be undone." />
        </span>
        {channel.isPublic ? (
          <p className="mt-2">
            <FormattedMessage defaultMessage="Public and collaborative notes and maps will move to the space (all members can edit collaborative ones). Private ones stay private." />
          </p>
        ) : (
          <p className="mt-2">
            <FormattedMessage defaultMessage="Notes and maps in this channel will not become public. Personal ones stay visible only to their creators." />
          </p>
        )}
      </div>
      <PaneFooterBox>
        <Button type="button" onClick={closePane} disabled={isMutating}>
          <FormattedMessage defaultMessage="Cancel" />
        </Button>
        <Button type="button" variant="danger" onClick={handleConfirm} disabled={isMutating}>
          <FormattedMessage defaultMessage="Delete" />
        </Button>
      </PaneFooterBox>
    </PaneBox>
  );
};

export const PaneDeleteChannel: FC<{ channelId: string; spaceId?: string }> = ({
  channelId,
  spaceId,
}) => {
  const { data: channel, error } = useQueryChannel(channelId, spaceId);

  if (channel) return <PaneDeleteChannelBody channel={channel} />;
  if (error) {
    return (
      <PaneFailed
        code={error.code}
        title={<FormattedMessage defaultMessage="Failed to query the channel" />}
      />
    );
  }
  return <PaneLoading />;
};

export default PaneDeleteChannel;
