import { type ApiError, type Space, type SpaceMemberWithUser } from '@boluo/api';
import { post } from '@boluo/api-browser';
import Check from '@boluo/icons/Check';
import Clipboard from '@boluo/icons/Clipboard';
import UserPlus from '@boluo/icons/UserPlus';
import UserX from '@boluo/icons/UserX';
import { type FC, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import useSWRMutation from 'swr/mutation';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import Icon from '@boluo/ui/Icon';
import { unwrap } from '@boluo/utils/result';
import { neverMind } from '@boluo/utils/function';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { useCopyText } from '@boluo/ui/hooks/useCopyText';
import { useSWRConfig } from 'swr';
import { ConfirmPopover } from '../ConfirmPopover';
import { useSpaceInviteLink } from '../../hooks/useSpaceInviteLink';

interface Props {
  space: Space;
  mySpaceMember: SpaceMemberWithUser | null;
}

const OwnerReturnHint: FC<{ spaceId: string }> = ({ spaceId }) => {
  const link = useSpaceInviteLink(spaceId);
  const { copied, copy } = useCopyText();
  return (
    <p className="text-text-secondary pt-2">
      <FormattedMessage defaultMessage="You will still own it, and can come back through its invite link." />{' '}
      <ButtonInline disabled={link == null} onClick={() => link != null && void copy(link)}>
        <Icon icon={copied ? Check : Clipboard} />
        <span className="ml-1">
          {copied ? (
            <FormattedMessage defaultMessage="Copied" />
          ) : (
            <FormattedMessage defaultMessage="Copy" />
          )}
        </span>
      </ButtonInline>
    </p>
  );
};

export const SpaceLeaveButton: FC<Props> = ({ space, mySpaceMember }) => {
  const { mutate } = useSWRConfig();
  const isOwner = mySpaceMember?.user.id === space.ownerId;
  const [isConfirmOpen, setComfirmOpen] = useState(false);
  const key = ['/spaces/my_space_member', space.id] as const;
  const { trigger: leave, isMutating: isLeaving } = useSWRMutation<true, ApiError, typeof key>(
    key,
    ([_, id]) => post('/spaces/leave', { id }, {}).then(unwrap),
    {
      onSuccess: () => {
        void mutate(['/spaces/members', space.id]);
        setComfirmOpen(false);
      },
    },
  );
  return (
    <ConfirmPopover
      open={isConfirmOpen}
      onOpenChange={setComfirmOpen}
      opensOnTrigger={mySpaceMember != null}
      className="w-72"
      trigger={(props) => (
        <PaneHeaderButton
          icon={mySpaceMember == null ? <UserPlus /> : <UserX />}
          isLoading={isLeaving}
          {...props}
        >
          <span className="text-xs">
            {mySpaceMember == null ? (
              <FormattedMessage defaultMessage="Join Space" />
            ) : (
              <FormattedMessage defaultMessage="Leave Space" />
            )}
          </span>
        </PaneHeaderButton>
      )}
      confirmLabel={<FormattedMessage defaultMessage="Leave" />}
      onConfirm={() => void leave().catch(neverMind)}
      isConfirming={isLeaving}
    >
      <FormattedMessage
        defaultMessage='Are you sure to leave the "{spaceName}" space?'
        values={{ spaceName: space.name }}
      />
      {isOwner && <OwnerReturnHint spaceId={space.id} />}
    </ConfirmPopover>
  );
};
