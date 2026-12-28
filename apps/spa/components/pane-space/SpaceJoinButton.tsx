import AlertTriangle from '@boluo/icons/AlertTriangle';
import UserPlus from '@boluo/icons/UserPlus';
import { type ReactNode, type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { neverMind } from '@boluo/utils/function';
import { PaneHeaderButton } from '@boluo/ui/PaneHeaderButton';
import { Spinner } from '@boluo/ui/Spinner';
import { useJoinSpace } from '../../hooks/useJoinSpace';

interface Props {
  spaceId: string;
}

export const SpaceJoinButton: FC<Props> = ({ spaceId }) => {
  const { trigger: join, isMutating: isJoining, error } = useJoinSpace(spaceId);
  let icon: ReactNode = <UserPlus />;
  if (isJoining) {
    icon = <Spinner />;
  } else if (error) {
    icon = <AlertTriangle />;
  }
  return (
    <PaneHeaderButton
      className="SpaceJoinButton"
      isLoading={isJoining}
      icon={icon}
      onClick={() => void join().catch(neverMind)}
    >
      <span className="text-xs">
        <FormattedMessage defaultMessage="Join Space" />
      </span>
    </PaneHeaderButton>
  );
};
