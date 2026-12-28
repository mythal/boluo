import { post } from '@boluo/api-browser';
import UserX from '@boluo/icons/UserX';
import { type FC, useCallback, useState, useMemo } from 'react';
import { FormattedMessage } from 'react-intl';
import useSWRMutation, { type MutationFetcher } from 'swr/mutation';
import { Spinner } from '@boluo/ui/Spinner';
import { type Empty } from '@boluo/types';
import { neverMind } from '@boluo/utils/function';
import { useQueryChannel } from '@boluo/hooks/useQueryChannel';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import Icon from '@boluo/ui/Icon';
import { useQueryChannelMembers } from '@boluo/hooks/useQueryChannelMembers';
import { type MemberWithUser } from '@boluo/api';
import { useMember } from '../../hooks/useMember';
import { ConfirmPopover } from '../ConfirmPopover';

interface Props {
  channelId: string;
  spaceId?: string;
  onSuccess?: () => void;
}

const leave: MutationFetcher<void, [string, string], Empty> = async ([_, channelId]) => {
  await post('/channels/leave', { id: channelId }, {});
};

export const MemberLeaveButton: FC<Props> = ({ channelId, spaceId, onSuccess }) => {
  const { data: channel, isLoading } = useQueryChannel(channelId, spaceId);
  const { trigger, isMutating } = useSWRMutation(['/channels/members', channelId], leave, {
    onSuccess,
  });
  const myMember = useMember();
  const [isConfirmOpen, setComfirmOpen] = useState(false);
  const confirm = useCallback(() => {
    setComfirmOpen(false);
    void trigger({}).catch(neverMind);
  }, [trigger]);
  return (
    <ConfirmPopover
      open={isConfirmOpen}
      onOpenChange={setComfirmOpen}
      trigger={(props) => (
        <PaneHeaderButton disabled={myMember == null || isMutating || isLoading} {...props}>
          {isMutating || isLoading ? <Spinner /> : <Icon icon={UserX} />}
          <FormattedMessage defaultMessage="Leave" />
        </PaneHeaderButton>
      )}
      confirmLabel={<FormattedMessage defaultMessage="Leave" />}
      onConfirm={confirm}
      isConfirming={channel == null}
    >
      <FormattedMessage
        defaultMessage="Are you sure you want to leave {channelName}?"
        values={{ channelName: channel?.name }}
      />
    </ConfirmPopover>
  );
};
