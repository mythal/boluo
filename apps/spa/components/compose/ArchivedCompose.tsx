import type { MemberWithUser } from '@boluo/api';
import AlertTriangle from '@boluo/icons/AlertTriangle';
import ArchiveRestore from '@boluo/icons/ArchiveRestore';
import { ButtonInline } from '@boluo/ui/ButtonInline';
import { ComposeFallbackBox } from '@boluo/ui/ComposeFallbackBox';
import Icon from '@boluo/ui/Icon';
import { Spinner } from '@boluo/ui/Spinner';
import { neverMind } from '@boluo/utils/function';
import { type ReactNode, type FC } from 'react';
import { FormattedMessage } from 'react-intl';
import { useUnarchiveChannel } from '../../hooks/useUnarchiveChannel';

interface Props {
  member: MemberWithUser;
}

export const ArchivedCompose: FC<Props> = ({ member }) => {
  const { trigger: unarchive, isMutating, error } = useUnarchiveChannel(member.channel.channelId);
  let icon: ReactNode = <Icon icon={ArchiveRestore} />;
  if (isMutating) {
    icon = <Spinner />;
  } else if (error) {
    icon = <Icon icon={AlertTriangle} />;
  }
  return (
    <ComposeFallbackBox
      description={
        <>
          <FormattedMessage defaultMessage="This channel is archived" />
          {member.space.isAdmin && (
            <ButtonInline
              className="ml-1 gap-1"
              disabled={isMutating}
              onClick={() => void unarchive().catch(neverMind)}
            >
              {icon} <FormattedMessage defaultMessage="Unarchive" />
            </ButtonInline>
          )}
        </>
      }
    />
  );
};
