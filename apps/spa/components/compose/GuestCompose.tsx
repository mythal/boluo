import { useQueryCurrentUser } from '@boluo/hooks/useQueryCurrentUser';
import { FormattedMessage } from 'react-intl';
import { ComposeFallbackBox } from '@boluo/ui/ComposeFallbackBox';
import { type ReactNode, type FC } from 'react';
import { useQuerySpace } from '@boluo/hooks/useQuerySpace';
import { useQuerySpaceMembers } from '@boluo/hooks/useQuerySpaceMembers';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { neverMind } from '@boluo/utils/function';
import { useMutateJoinChannel } from '@boluo/hooks/useMutateJoinChannel';
import AlertTriangle from '@boluo/icons/AlertTriangle';
import LogIn from '@boluo/icons/LogIn';
import UserPlus from '@boluo/icons/UserPlus';
import Icon from '@boluo/ui/Icon';
import { Spinner } from '@boluo/ui/Spinner';
import { useJoinSpace } from '../../hooks/useJoinSpace';
import { useOpenPane } from '../../hooks/useOpenPane';

interface Props {
  channelId: string;
  spaceId: string;
}

export const GuestCompose: FC<Props> = ({ channelId, spaceId }) => {
  const openPane = useOpenPane();
  const { data: currentUser } = useQueryCurrentUser();
  const {
    data: spaceMembers,
    isLoading: isQueryingMember,
    error: queryMembersError,
  } = useQuerySpaceMembers(spaceId);
  const {
    isMutating: isJoining,
    error: joinError,
    trigger: join,
  } = useMutateJoinChannel(channelId);
  const { data: space } = useQuerySpace(spaceId);
  const {
    isMutating: isJoiningSpace,
    error: joinSpaceError,
    trigger: joinSpace,
  } = useJoinSpace(spaceId);
  if (!currentUser) {
    return (
      <ComposeFallbackBox
        description={
          <>
            <FormattedMessage defaultMessage="You are not logged in" />
            <ButtonInline className="ml-1" onClick={() => openPane({ type: 'LOGIN' })}>
              <Icon icon={LogIn} /> <FormattedMessage defaultMessage="Login" />
            </ButtonInline>
          </>
        }
      />
    );
  }
  const joinSpaceAndChannel = async () => {
    await joinSpace();
    await join({});
  };
  let icon: ReactNode = <Icon icon={UserPlus} />;
  if (isQueryingMember || isJoining) {
    icon = <Spinner />;
  } else if (queryMembersError || joinError) {
    icon = <Icon icon={AlertTriangle} />;
  } else if (spaceMembers && !(currentUser.id in spaceMembers)) {
    if (isJoiningSpace) {
      icon = <Spinner />;
    } else if (joinSpaceError) {
      icon = <Icon icon={AlertTriangle} />;
    }
    return (
      <ComposeFallbackBox
        description={
          <>
            <FormattedMessage defaultMessage="You are not a member of this space" />
            {space?.isPublic && (
              <ButtonInline
                className="ml-1"
                disabled={isJoiningSpace}
                onClick={() => void joinSpaceAndChannel().catch(neverMind)}
              >
                {icon} <FormattedMessage defaultMessage="Join Space and Channel" />
              </ButtonInline>
            )}
          </>
        }
      />
    );
  }
  return (
    <ComposeFallbackBox
      description={
        <>
          <span className="mr-1">
            <FormattedMessage defaultMessage="You are not a member of this channel" />
          </span>
          <ButtonInline disabled={isJoining} onClick={() => void join({}).catch(neverMind)}>
            {icon} <FormattedMessage defaultMessage="Join" />
          </ButtonInline>
        </>
      }
    />
  );
};
